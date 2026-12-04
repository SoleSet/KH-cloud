import { Controller, Post, Body, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AiService, AiChatMessage } from './ai.service';

@Controller('api/ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Post('chat')
  async chat(
    @Req() req: Request & { user: { id: string } },
    @Body()
    body: {
      teamId: string;
      messages: AiChatMessage[];
      context?: { activeTab?: string; selectedProjectId?: string; selectedBucketId?: string };
    },
  ) {
    return this.aiService.chat(req.user.id, body.teamId, body.messages, body.context);
  }

  @Post('analyze-repo')
  async analyzeRepo(
    @Req() req: Request & { user: { id: string } },
    @Body() body: { teamId: string; repo: string; branch?: string; rootDir?: string },
  ) {
    return this.aiService.analyzeRepoForDeploy(req.user.id, body.teamId, {
      repo: body.repo,
      branch: body.branch,
      rootDir: body.rootDir,
    });
  }
}
