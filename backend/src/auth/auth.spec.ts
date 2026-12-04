import { BadRequestException, ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { TokenService } from './token.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RbacService } from '../guards/rbac.service';

describe('Auth, Login & RBAC Suite', () => {
  describe('TokenService', () => {
    let tokenService: TokenService;

    beforeEach(() => {
      process.env.JWT_SECRET = 'super-secure-test-secret-key-at-least-32-chars';
      tokenService = new TokenService();
      tokenService.onModuleInit();
    });

    it('signs and verifies access tokens', async () => {
      const token = await tokenService.signAccessToken('user-123');
      expect(token.split('.')).toHaveLength(3);

      const payload = await tokenService.verifyToken(token);
      expect(payload).toEqual({ sub: 'user-123', type: 'access' });
    });

    it('signs and verifies refresh tokens', async () => {
      const token = await tokenService.signRefreshToken('user-456');
      const payload = await tokenService.verifyToken(token);
      expect(payload).toEqual({ sub: 'user-456', type: 'refresh' });
    });

    it('rejects tampered or invalid tokens', async () => {
      const token = await tokenService.signAccessToken('user-123');
      const tampered = token.slice(0, -4) + 'XXXX';
      await expect(tokenService.verifyToken(tampered)).rejects.toThrow();
      await expect(tokenService.verifyToken('not.a.jwt')).rejects.toThrow();
    });
  });

  describe('JwtAuthGuard', () => {
    let guard: JwtAuthGuard;
    let reflector: { getAllAndOverride: jest.Mock };
    let tokenService: TokenService;

    const makeContext = (req: any) =>
      ({
        getHandler: () => ({}),
        getClass: () => ({}),
        switchToHttp: () => ({
          getRequest: () => req,
        }),
      }) as any;

    beforeEach(() => {
      process.env.JWT_SECRET = 'super-secure-test-secret-key-at-least-32-chars';
      tokenService = new TokenService();
      tokenService.onModuleInit();
      reflector = { getAllAndOverride: jest.fn().mockReturnValue(false) };
      guard = new JwtAuthGuard(reflector as unknown as Reflector, tokenService);
    });

    it('allows @Public() routes without a token', async () => {
      reflector.getAllAndOverride.mockReturnValue(true);
      const req: any = { headers: {}, cookies: {}, query: {} };
      await expect(guard.canActivate(makeContext(req))).resolves.toBe(true);
      expect(req.user).toBeUndefined();
    });

    it('attaches req.user on @Public() route when valid access cookie is present', async () => {
      reflector.getAllAndOverride.mockReturnValue(true);
      const token = await tokenService.signAccessToken('user-pub');
      const req: any = { headers: {}, cookies: { kh_session: token }, query: {} };
      await expect(guard.canActivate(makeContext(req))).resolves.toBe(true);
      expect(req.user).toEqual({ id: 'user-pub' });
    });

    it('throws UnauthorizedException on protected route with no token', async () => {
      const req: any = { headers: {}, cookies: {}, query: {} };
      await expect(guard.canActivate(makeContext(req))).rejects.toThrow(UnauthorizedException);
    });

    it('authenticates via kh_session cookie', async () => {
      const token = await tokenService.signAccessToken('user-cookie');
      const req: any = { headers: {}, cookies: { kh_session: token }, query: {} };
      await expect(guard.canActivate(makeContext(req))).resolves.toBe(true);
      expect(req.user).toEqual({ id: 'user-cookie' });
    });

    it('authenticates via Authorization Bearer JWT header', async () => {
      const token = await tokenService.signAccessToken('user-bearer');
      const req: any = { headers: { authorization: `Bearer ${token}` }, cookies: {}, query: {} };
      await expect(guard.canActivate(makeContext(req))).resolves.toBe(true);
      expect(req.user).toEqual({ id: 'user-bearer' });
    });

    it('rejects bare UUID Bearer tokens', async () => {
      const req: any = {
        headers: { authorization: 'Bearer 123e4567-e89b-12d3-a456-426614174000' },
        cookies: {},
        query: {},
      };
      await expect(guard.canActivate(makeContext(req))).rejects.toThrow(UnauthorizedException);
    });

    it('rejects refresh tokens on protected routes', async () => {
      const refresh = await tokenService.signRefreshToken('user-ref');
      const req: any = { headers: { authorization: `Bearer ${refresh}` }, cookies: {}, query: {} };
      await expect(guard.canActivate(makeContext(req))).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('RbacService', () => {
    let rbac: RbacService;
    let prisma: any;

    beforeEach(() => {
      prisma = {
        user: { findUnique: jest.fn() },
        team: { findUnique: jest.fn() },
        teamMember: { findUnique: jest.fn() },
        project: { findUnique: jest.fn() },
        databaseInstance: { findUnique: jest.fn() },
      };
      rbac = new RbacService(prisma);
    });

    it('throws BadRequestException when teamId is missing', async () => {
      await expect(rbac.verifyTeamRole('user-1', '')).rejects.toThrow(BadRequestException);
    });

    it('grants OWNER access to platform ADMIN users', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'admin-1', role: 'ADMIN' });
      prisma.team.findUnique.mockResolvedValue({ id: 'team-1', name: 'Core' });

      const res = await rbac.verifyTeamRole('admin-1', 'team-1', 'OWNER');
      expect(res.role).toBe('OWNER');
      expect(res.isPlatformAdmin).toBe(true);
    });

    it('denies non-members with ForbiddenException', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'user-2', role: 'USER' });
      prisma.teamMember.findUnique.mockResolvedValue(null);

      await expect(rbac.verifyTeamRole('user-2', 'team-1', 'VIEWER')).rejects.toThrow(ForbiddenException);
    });

    it('enforces role hierarchy (VIEWER cannot perform DEVELOPER action)', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'user-3', role: 'USER' });
      prisma.teamMember.findUnique.mockResolvedValue({
        teamId: 'team-1',
        userId: 'user-3',
        role: 'VIEWER',
        team: { id: 'team-1' },
      });

      await expect(rbac.verifyTeamRole('user-3', 'team-1', 'DEVELOPER')).rejects.toThrow(ForbiddenException);
      await expect(rbac.verifyTeamRole('user-3', 'team-1', 'VIEWER')).resolves.toMatchObject({ role: 'VIEWER' });
    });

    it('throws NotFoundException when verifying missing project', async () => {
      prisma.project.findUnique.mockResolvedValue(null);
      await expect(rbac.verifyProjectAccess('user-1', 'missing-proj')).rejects.toThrow(NotFoundException);
    });
  });
});
