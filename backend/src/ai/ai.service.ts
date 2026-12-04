import {
  Injectable,
  BadRequestException,
  ServiceUnavailableException,
  Logger,
} from '@nestjs/common';
import axios from 'axios';
import { PrismaService } from '../prisma/prisma.service';
import { RbacService } from '../guards/rbac.service';
import { ProjectsService } from '../projects/projects.service';
import { DatabasesService } from '../databases/databases.service';
import { EdgeFunctionsService } from '../edge-functions/edge-functions.service';
import { PlanLimitsService } from '../billing/plan-limits.service';

export interface AiChatMessage {
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string | null;
  tool_call_id?: string;
  name?: string;
  tool_calls?: any[];
}

export interface AiActionLog {
  tool: string;
  summary: string;
  success: boolean;
}

const AI_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'list_projects',
      description: 'List all websites/projects in the current user team workspace.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'inspect_project',
      description:
        'Inspect a specific project in the current team, including its build/start commands, port, domains, and latest deployment logs so you can diagnose errors and suggest fixes.',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'The ID of the project to inspect.' },
        },
        required: ['projectId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_and_deploy_project',
      description:
        'Create a new website/application project in the current team workspace and immediately trigger its first deployment.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Project display name.' },
          githubRepo: { type: 'string', description: 'GitHub repository (e.g. owner/repo).' },
          githubBranch: { type: 'string', description: 'Git branch (defaults to main).' },
          port: { type: 'number', description: 'Listening port (defaults to 3000).' },
          buildCommand: { type: 'string', description: 'Optional custom build command.' },
          startCommand: { type: 'string', description: 'Optional custom start command.' },
        },
        required: ['name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'trigger_deploy',
      description: 'Trigger a new deployment for an existing project in the current team.',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'The ID of the project to deploy.' },
        },
        required: ['projectId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_database',
      description:
        'Provision an isolated PostgreSQL, MySQL, or Redis database in the current team workspace and return its connection template.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Database name.' },
          type: {
            type: 'string',
            enum: ['POSTGRESQL', 'MYSQL', 'REDIS'],
            description: 'Database engine type.',
          },
        },
        required: ['name', 'type'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_edge_function',
      description: 'Create a serverless Edge Function in the current team workspace.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Edge function name.' },
          code: { type: 'string', description: 'Optional JavaScript handler code.' },
        },
        required: ['name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_resources_summary',
      description:
        'List all databases, edge functions, and S3 storage buckets in the current team workspace to guide the user on how to connect them.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
];

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly rbac: RbacService,
    private readonly projects: ProjectsService,
    private readonly databases: DatabasesService,
    private readonly edgeFunctions: EdgeFunctionsService,
    private readonly planLimits: PlanLimitsService,
  ) {}

  async chat(
    userId: string,
    teamId: string,
    userMessages: AiChatMessage[],
    context?: { activeTab?: string; selectedProjectId?: string; selectedBucketId?: string },
  ) {
    if (!teamId) {
      throw new BadRequestException('teamId is required.');
    }
    if (!Array.isArray(userMessages) || userMessages.length === 0) {
      throw new BadRequestException('messages must be a non-empty array.');
    }

    // Strict tenant + approval check using verified req.user.id
    const auth = await this.rbac.verifyTeamRole(userId, teamId, 'VIEWER');

    const apiKey = process.env.NVIDIA_NIM_API_KEY;
    if (!apiKey) {
      throw new ServiceUnavailableException(
        'AI Assistant is not configured yet. Please set NVIDIA_NIM_API_KEY in the server environment.',
      );
    }

    const baseUrl =
      (process.env.NVIDIA_NIM_BASE_URL || 'https://integrate.api.nvidia.com/v1').replace(/\/+$/, '');
    const model = process.env.NVIDIA_NIM_MODEL || 'meta/llama-3.1-70b-instruct';

    const contextLine = context?.activeTab
      ? `User UI context: activeTab="${context.activeTab}"${context.selectedProjectId ? `, selectedProjectId="${context.selectedProjectId}"` : ''}${context.selectedBucketId ? `, selectedBucketId="${context.selectedBucketId}"` : ''}.`
      : '';

    const systemPrompt = [
      'You are KH-Cloud AI Deploy Assistant, helping the user inside their own isolated workspace.',
      `Current workspace: team="${auth.team.name}" (teamId="${teamId}"), userRole="${auth.role}".`,
      contextLine,
      'SECURITY RULE: You only have access to this user team workspace via the provided tools. Never claim access to other users or teams, and never ask for or reveal raw secret keys.',
      'CAPABILITIES: Help the user inspect project structure/logs, suggest Dockerfile/build/start/env fixes, deploy websites, provision PostgreSQL/MySQL/Redis databases, create Edge Functions, and explain step-by-step how to connect apps to databases, S3 storage, and Edge Functions. Format replies cleanly with GitHub-flavored Markdown.',
      'Keep answers concise, practical, and action-oriented.',
    ]
      .filter(Boolean)
      .join('\n');

    // Only keep user/assistant text turns from client input to prevent prompt/tool spoofing
    const sanitizedHistory: AiChatMessage[] = userMessages
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .slice(-16)
      .map((m) => ({ role: m.role, content: String(m.content).slice(0, 4000) }));

    const conversation: any[] = [{ role: 'system', content: systemPrompt }, ...sanitizedHistory];
    const actionsExecuted: AiActionLog[] = [];

    for (let step = 0; step < 5; step++) {
      let response: any;
      try {
        response = await axios.post(
          `${baseUrl}/chat/completions`,
          {
            model,
            messages: conversation,
            tools: AI_TOOLS,
            tool_choice: 'auto',
            temperature: 0.2,
            max_tokens: 1024,
          },
          {
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
            },
            timeout: 30000,
          },
        );
      } catch (err: any) {
        const status = err?.response?.status;
        const nimMsg =
          err?.response?.data?.detail ||
          err?.response?.data?.error?.message ||
          err?.response?.data?.message ||
          err?.message ||
          'NVIDIA NIM request failed';
        this.logger.error(`NVIDIA NIM API error (${status ?? 'network'}): ${nimMsg}`);

        // Fallback without tool-calling if the selected model does not support tools
        if (status === 400 || status === 422) {
          try {
            const plainResp = await axios.post(
              `${baseUrl}/chat/completions`,
              {
                model,
                messages: conversation.filter((m) => m.role !== 'tool').map((m) => ({
                  role: m.role,
                  content: m.content ?? '',
                })),
                temperature: 0.2,
                max_tokens: 1024,
              },
              {
                headers: {
                  Authorization: `Bearer ${apiKey}`,
                  'Content-Type': 'application/json',
                },
                timeout: 30000,
              },
            );
            const fallbackMsg = plainResp.data?.choices?.[0]?.message?.content;
            if (fallbackMsg) {
              return { reply: fallbackMsg, actionsExecuted, model };
            }
          } catch (fallbackErr: any) {
            this.logger.error(`NVIDIA NIM fallback error: ${fallbackErr?.message}`);
          }
        }

        throw new ServiceUnavailableException(`NVIDIA NIM error (${status ?? 'network'}): ${nimMsg}`);
      }

      const choice = response.data?.choices?.[0]?.message;
      if (!choice) {
        throw new ServiceUnavailableException('Empty response from NVIDIA NIM API.');
      }

      if (!choice.tool_calls || choice.tool_calls.length === 0) {
        return {
          reply: choice.content || '',
          actionsExecuted,
          model,
        };
      }

      conversation.push({
        role: 'assistant',
        content: choice.content ?? null,
        tool_calls: choice.tool_calls,
      });

      for (const tc of choice.tool_calls) {
        const fnName = tc.function?.name;
        let args: Record<string, any> = {};
        try {
          args = tc.function?.arguments ? JSON.parse(tc.function.arguments) : {};
        } catch {
          args = {};
        }

        const toolResult = await this.executeScopedTool(userId, teamId, fnName, args, actionsExecuted);
        conversation.push({
          role: 'tool',
          tool_call_id: tc.id,
          name: fnName,
          content: JSON.stringify(toolResult),
        });
      }
    }

    return {
      reply: 'Completed the requested workspace actions.',
      actionsExecuted,
      model,
    };
  }

  /**
   * Executes an AI tool strictly scoped to the verified userId and teamId.
   */
  async executeScopedTool(
    userId: string,
    teamId: string,
    toolName: string,
    args: Record<string, any>,
    actionsExecuted: AiActionLog[],
  ): Promise<Record<string, any>> {
    try {
      switch (toolName) {
        case 'list_projects': {
          await this.rbac.verifyTeamRole(userId, teamId, 'VIEWER');
          const projects = await this.prisma.project.findMany({
            where: { teamId },
            select: {
              id: true,
              name: true,
              slug: true,
              status: true,
              githubRepo: true,
              githubBranch: true,
              port: true,
              domains: { select: { hostname: true, status: true } },
            },
          });
          actionsExecuted.push({ tool: toolName, summary: `Listed ${projects.length} project(s)`, success: true });
          return { projects };
        }

        case 'inspect_project': {
          await this.rbac.verifyTeamRole(userId, teamId, 'VIEWER');
          const project = await this.prisma.project.findFirst({
            where: { id: String(args.projectId || ''), teamId },
            select: {
              id: true,
              name: true,
              slug: true,
              status: true,
              githubRepo: true,
              githubBranch: true,
              rootDirectory: true,
              installCommand: true,
              buildCommand: true,
              startCommand: true,
              port: true,
              domains: { select: { hostname: true, sslStatus: true } },
              deployments: {
                orderBy: { createdAt: 'desc' },
                take: 3,
                select: { id: true, status: true, createdAt: true, buildLogs: true },
              },
            },
          });
          if (!project) {
            return { error: 'Project not found in your workspace.' };
          }
          // Truncate logs to keep prompt compact
          const trimmed = {
            ...project,
            deployments: project.deployments.map((d) => ({
              ...d,
              buildLogs: d.buildLogs ? d.buildLogs.slice(-1500) : '',
            })),
          };
          actionsExecuted.push({ tool: toolName, summary: `Inspected ${project.name}`, success: true });
          return { project: trimmed };
        }

        case 'create_and_deploy_project': {
          await this.rbac.verifyTeamRole(userId, teamId, 'DEVELOPER');
          await this.planLimits.enforceProjectLimit(teamId);
          const project = await this.projects.createProject({
            name: String(args.name),
            teamId,
            userId,
            githubRepo: args.githubRepo ? String(args.githubRepo) : undefined,
            githubBranch: args.githubBranch ? String(args.githubBranch) : 'main',
            port: args.port ? Number(args.port) : 3000,
            buildCommand: args.buildCommand ? String(args.buildCommand) : undefined,
            startCommand: args.startCommand ? String(args.startCommand) : undefined,
          });
          const deployment = await this.projects.triggerDeployment(project.id, teamId, {
            triggeredBy: 'MANUAL',
            triggeredByName: 'AI Deploy Assistant',
          });
          actionsExecuted.push({
            tool: toolName,
            summary: `Created & triggered deploy for ${project.name}`,
            success: true,
          });
          return {
            project: { id: project.id, name: project.name, slug: project.slug, port: project.port },
            deployment: { id: deployment.id, status: deployment.status },
          };
        }

        case 'trigger_deploy': {
          await this.rbac.verifyTeamRole(userId, teamId, 'DEVELOPER');
          const deployment = await this.projects.triggerDeployment(String(args.projectId || ''), teamId, {
            triggeredBy: 'MANUAL',
            triggeredByName: 'AI Deploy Assistant',
          });
          actionsExecuted.push({ tool: toolName, summary: `Triggered deployment ${deployment.id}`, success: true });
          return { deployment: { id: deployment.id, status: deployment.status } };
        }

        case 'create_database': {
          await this.rbac.verifyTeamRole(userId, teamId, 'DEVELOPER');
          await this.planLimits.enforceDatabaseLimit(teamId);
          const dbType = String(args.type || 'POSTGRESQL').toUpperCase() as any;
          const db = await this.databases.createDatabase({
            name: String(args.name),
            type: dbType,
            teamId,
          });
          actionsExecuted.push({ tool: toolName, summary: `Created ${dbType} database ${db.name}`, success: true });
          return {
            database: {
              id: db.id,
              name: db.name,
              type: db.type,
              host: db.host,
              port: db.port,
              dbName: db.dbName,
              connectionHint:
                db.type === 'POSTGRESQL'
                  ? `postgresql://<username>:<password>@${db.host}:${db.port}/${db.dbName}`
                  : db.type === 'REDIS'
                    ? `redis://:<password>@${db.host}:${db.port}`
                    : `mysql://<username>:<password>@${db.host}:${db.port}/${db.dbName}`,
            },
          };
        }

        case 'create_edge_function': {
          await this.rbac.verifyTeamRole(userId, teamId, 'DEVELOPER');
          await this.planLimits.enforceEdgeFunctionLimit(teamId);
          const fn = await this.edgeFunctions.createFunction({
            name: String(args.name),
            teamId,
          });
          if (args.code) {
            await this.edgeFunctions.updateFunction(fn.id, teamId, { code: String(args.code) });
          }
          actionsExecuted.push({ tool: toolName, summary: `Created Edge Function ${fn.name}`, success: true });
          return { edgeFunction: { id: fn.id, name: fn.name, slug: fn.slug } };
        }

        case 'list_resources_summary': {
          await this.rbac.verifyTeamRole(userId, teamId, 'VIEWER');
          const [databases, edgeFunctions, buckets] = await Promise.all([
            this.prisma.databaseInstance.findMany({
              where: { teamId },
              select: { id: true, name: true, type: true, host: true, port: true, dbName: true, status: true },
            }),
            this.prisma.edgeFunction.findMany({
              where: { teamId },
              select: { id: true, name: true, slug: true, invokeCount: true },
            }),
            this.prisma.bucket.findMany({
              where: { teamId },
              select: { id: true, name: true, isPublic: true },
            }),
          ]);
          actionsExecuted.push({ tool: toolName, summary: 'Listed workspace resources', success: true });
          return { databases, edgeFunctions, buckets };
        }

        default:
          return { error: `Unknown tool: ${toolName}` };
      }
    } catch (err: any) {
      this.logger.warn(`AI tool ${toolName} failed for team ${teamId}: ${err.message}`);
      actionsExecuted.push({ tool: toolName, summary: err.message || 'Tool failed', success: false });
      return { error: err.message || 'Action failed.' };
    }
  }
}
