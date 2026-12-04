import { BadRequestException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ProjectsService } from './projects.service';
import { WebhookController } from '../webhook.controller';

describe('Projects, Deployments & Webhook Suite', () => {
  let service: ProjectsService;
  let prisma: any;
  let githubApp: any;
  let networkingService: any;
  let traefikDriver: any;

  beforeEach(() => {
    prisma = {
      project: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      domain: { create: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
      auditLog: { create: jest.fn() },
      deployment: {
        create: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
      },
    };
    githubApp = { verifyWebhookSignature: jest.fn() };
    networkingService = {};
    traefikDriver = {};

    service = new ProjectsService(prisma, githubApp, networkingService, traefikDriver);
    jest.spyOn(service as any, 'runLiveDeploymentEngine').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('createProject', () => {
    it('creates a project with slug, default domain, and audit log', async () => {
      prisma.project.findFirst.mockResolvedValue(null);
      prisma.project.create.mockResolvedValue({
        id: 'proj-1',
        name: 'My Cool App',
        slug: 'my-cool-app',
        teamId: 'team-1',
        port: 3000,
      });

      const res = await service.createProject({
        name: 'My Cool App',
        teamId: 'team-1',
        githubRepo: 'SoleSet/KH-cloud',
        githubBranch: 'main',
      });

      expect(res.slug).toBe('my-cool-app');
      expect(prisma.domain.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            projectId: 'proj-1',
            hostname: expect.stringContaining('my-cool-app.'),
          }),
        }),
      );
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ action: 'PROJECT.CREATE', targetId: 'proj-1' }),
        }),
      );
    });

    it('rejects duplicate project slug within the same team', async () => {
      prisma.project.findFirst.mockResolvedValue({ id: 'existing' });
      await expect(
        service.createProject({ name: 'My Cool App', teamId: 'team-1' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects invalid GitHub branch names', async () => {
      prisma.project.findFirst.mockResolvedValue(null);
      await expect(
        service.createProject({
          name: 'App',
          teamId: 'team-1',
          githubBranch: 'main; rm -rf /',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects rootDirectory path traversal attempts', async () => {
      prisma.project.findFirst.mockResolvedValue(null);
      await expect(
        service.createProject({
          name: 'App',
          teamId: 'team-1',
          rootDirectory: '../../etc',
        }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.createProject({
          name: 'App',
          teamId: 'team-1',
          rootDirectory: '/etc',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('triggerDeployment & concurrency queue', () => {
    it('throws NotFoundException when project is not in team', async () => {
      prisma.project.findFirst.mockResolvedValue(null);
      await expect(service.triggerDeployment('missing', 'team-1')).rejects.toThrow(NotFoundException);
    });

    it('creates a deployment and starts the deployment engine when idle', async () => {
      prisma.project.findFirst.mockResolvedValue({
        id: 'proj-1',
        teamId: 'team-1',
        githubBranch: 'main',
      });
      prisma.deployment.create.mockResolvedValue({
        id: 'dep-1',
        projectId: 'proj-1',
        status: 'QUEUED',
      });

      const dep = await service.triggerDeployment('proj-1', 'team-1', {
        triggeredBy: 'MANUAL',
        triggeredByName: 'khawarahemad',
      });

      expect(dep.id).toBe('dep-1');
      expect((service as any).runLiveDeploymentEngine).toHaveBeenCalledWith('proj-1', 'dep-1', undefined);
    });

    it('queues second concurrent deployment for the same project', async () => {
      prisma.project.findFirst.mockResolvedValue({
        id: 'proj-1',
        teamId: 'team-1',
        githubBranch: 'main',
      });
      prisma.deployment.create
        .mockResolvedValueOnce({ id: 'dep-1', projectId: 'proj-1', status: 'QUEUED' })
        .mockResolvedValueOnce({ id: 'dep-2', projectId: 'proj-1', status: 'QUEUED' });

      await service.triggerDeployment('proj-1', 'team-1');
      await service.triggerDeployment('proj-1', 'team-1');

      expect((service as any).runLiveDeploymentEngine).toHaveBeenCalledTimes(1);
      expect(prisma.deployment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'dep-2' },
          data: expect.objectContaining({ status: 'QUEUED' }),
        }),
      );
    });
  });

  describe('triggerGitOpsDeployment & debounce', () => {
    it('matches repo URL regardless of .git suffix and debounces duplicate webhooks', async () => {
      jest.useFakeTimers();
      prisma.project.findMany.mockResolvedValue([
        {
          id: 'proj-git',
          name: 'GitApp',
          teamId: 'team-1',
          githubRepo: 'https://github.com/SoleSet/KH-cloud.git',
          githubBranch: 'main',
        },
      ]);
      const triggerSpy = jest.spyOn(service, 'triggerDeployment').mockResolvedValue({ id: 'dep-git' } as any);

      await service.triggerGitOpsDeployment('SoleSet/KH-cloud', 'main', 'abc1234', 'feat: x', 'khawarahemad');
      await service.triggerGitOpsDeployment('SoleSet/KH-cloud', 'main', 'abc1234', 'feat: x', 'khawarahemad');

      expect(triggerSpy).toHaveBeenCalledTimes(1);
      expect(triggerSpy).toHaveBeenCalledWith(
        'proj-git',
        'team-1',
        expect.objectContaining({ triggeredBy: 'GITOPS', commitHash: 'abc1234' }),
      );
    });
  });

  describe('WebhookController', () => {
    it('rejects requests with invalid or missing webhook signature', async () => {
      githubApp.verifyWebhookSignature.mockReturnValue(false);
      const controller = new WebhookController(service, githubApp);

      await expect(
        controller.handleGithubWebhook({}, 'push', 'sha256=bad', { rawBody: Buffer.from('{}') }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('dispatches push events to triggerGitOpsDeployment when signature is valid', async () => {
      githubApp.verifyWebhookSignature.mockReturnValue(true);
      const gitopsSpy = jest.spyOn(service, 'triggerGitOpsDeployment').mockResolvedValue(undefined);
      const controller = new WebhookController(service, githubApp);

      const res = await controller.handleGithubWebhook(
        { repository: { full_name: 'SoleSet/KH-cloud' }, ref: 'refs/heads/main' },
        'push',
        'sha256=valid',
        { rawBody: Buffer.from('{}') },
      );

      expect(res).toEqual({ received: true });
      expect(gitopsSpy).toHaveBeenCalledWith('SoleSet/KH-cloud', 'main');
    });
  });
});
