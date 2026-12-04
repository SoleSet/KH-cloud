import { HttpException, HttpStatus } from '@nestjs/common';
import { PlanLimitsService } from './billing/plan-limits.service';
import { DDoSGuard } from './guards/ddos.guard';
import { MailService } from './mail/mail.service';

describe('Platform Services Suite (PlanLimits, DDoSGuard, Mail)', () => {
  describe('PlanLimitsService', () => {
    let limits: PlanLimitsService;
    let prisma: any;

    beforeEach(() => {
      prisma = {
        billingSubscription: { findUnique: jest.fn() },
        project: { count: jest.fn() },
        databaseInstance: { count: jest.fn() },
        edgeFunction: { count: jest.fn() },
      };
      limits = new PlanLimitsService(prisma);
    });

    it('defaults to hobby plan when no subscription exists', async () => {
      prisma.billingSubscription.findUnique.mockResolvedValue(null);
      expect(await limits.getTeamPlan('team-1')).toBe('hobby');
    });

    it('throws 402 Payment Required when hobby team exceeds 1 project', async () => {
      prisma.billingSubscription.findUnique.mockResolvedValue({ planId: 'hobby' });
      prisma.project.count.mockResolvedValue(1);

      await expect(limits.enforceProjectLimit('team-1')).rejects.toMatchObject({
        status: HttpStatus.PAYMENT_REQUIRED,
      });
    });

    it('blocks storage access on hobby plan and allows on pro plan', async () => {
      prisma.billingSubscription.findUnique.mockResolvedValue({ planId: 'hobby' });
      await expect(limits.enforceStorageAccess('team-1')).rejects.toThrow(HttpException);

      prisma.billingSubscription.findUnique.mockResolvedValue({ planId: 'pro' });
      await expect(limits.enforceStorageAccess('team-1')).resolves.toBeUndefined();
    });

    it('allows unlimited resources on enterprise plan', async () => {
      prisma.billingSubscription.findUnique.mockResolvedValue({ planId: 'enterprise' });
      await expect(limits.enforceProjectLimit('team-1')).resolves.toBeUndefined();
      await expect(limits.enforceDatabaseLimit('team-1')).resolves.toBeUndefined();
      await expect(limits.enforceEdgeFunctionLimit('team-1')).resolves.toBeUndefined();
    });
  });

  describe('DDoSGuard', () => {
    let guard: DDoSGuard;
    let redis: any;

    const makeCtx = (ip: string, url = '/api/projects') =>
      ({
        switchToHttp: () => ({
          getRequest: () => ({ ip, url, socket: { remoteAddress: ip } }),
          getResponse: () => ({ setHeader: jest.fn() }),
        }),
      }) as any;

    beforeEach(() => {
      redis = {
        get: jest.fn().mockResolvedValue(null),
        ttl: jest.fn().mockResolvedValue(120),
        incr: jest.fn().mockResolvedValue(1),
        expire: jest.fn().mockResolvedValue(1),
        set: jest.fn().mockResolvedValue('OK'),
        pipeline: jest.fn().mockReturnValue({
          incr: jest.fn().mockReturnThis(),
          expire: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            [null, 1],
            [null, 1],
          ]),
        }),
      };
      guard = new DDoSGuard(redis);
    });

    it('always allows trusted loopback IPs', async () => {
      await expect(guard.canActivate(makeCtx('127.0.0.1'))).resolves.toBe(true);
      await expect(guard.canActivate(makeCtx('::1'))).resolves.toBe(true);
      expect(redis.get).not.toHaveBeenCalled();
    });

    it('blocks banned IPs with 429 Too Many Requests', async () => {
      redis.get.mockResolvedValue('1');
      await expect(guard.canActivate(makeCtx('203.0.113.5'))).rejects.toMatchObject({
        status: HttpStatus.TOO_MANY_REQUESTS,
      });
    });

    it('rate-limits and auto-bans after exceeding violation threshold', async () => {
      process.env.DDOS_API_LIMIT = '5';
      process.env.DDOS_BAN_THRESHOLD = '3';
      redis.pipeline.mockReturnValue({
        incr: jest.fn().mockReturnThis(),
        expire: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([
          [null, 6],
          [null, 6],
        ]),
      });
      redis.incr.mockResolvedValue(3);

      await expect(guard.canActivate(makeCtx('203.0.113.9', '/api/projects'))).rejects.toMatchObject({
        status: HttpStatus.TOO_MANY_REQUESTS,
      });
      expect(redis.set).toHaveBeenCalledWith('ddos:ban:203.0.113.9', '1', 'EX', expect.any(Number));
    });
  });

  describe('MailService', () => {
    it('creates tables on init and lists mail domains scoped to team', async () => {
      const prisma: any = {
        $executeRawUnsafe: jest.fn().mockResolvedValue(0),
        $queryRawUnsafe: jest.fn().mockResolvedValue([]),
        mailDomain: {
          findMany: jest.fn().mockResolvedValue([{ id: 'md-1', domain: 'example.com' }]),
        },
      };
      const mail = new MailService(prisma);
      await mail.onModuleInit();

      expect(prisma.$executeRawUnsafe).toHaveBeenCalled();
      const domains = await mail.getDomains('team-1');
      expect(domains).toEqual([{ id: 'md-1', domain: 'example.com' }]);
    });
  });
});
