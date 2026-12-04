import { BadRequestException, ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as argon2 from 'argon2';
import { TokenService } from './token.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RbacService } from '../guards/rbac.service';
import { AppController } from '../app.controller';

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

    it('blocks unapproved users from deploying or creating team resources', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'user-pending', role: 'USER', isApproved: false });
      await expect(rbac.verifyTeamRole('user-pending', 'team-1', 'DEVELOPER')).rejects.toThrow(
        'Your account is pending admin approval. Please contact an admin to approve your access.',
      );
    });
  });

  describe('AppController (Email Register & Login)', () => {
    let controller: AppController;
    let prisma: any;
    let teams: any;
    let tokenService: TokenService;
    let res: any;

    beforeEach(() => {
      process.env.JWT_SECRET = 'super-secure-test-secret-key-at-least-32-chars';
      tokenService = new TokenService();
      tokenService.onModuleInit();

      prisma = {
        user: { findUnique: jest.fn(), create: jest.fn() },
        account: { create: jest.fn() },
      };
      teams = {
        createTeam: jest.fn().mockResolvedValue({ id: 'team-1', name: "User's Team" }),
        getTeams: jest.fn().mockResolvedValue([{ id: 'team-1', name: "User's Team" }]),
      };
      res = { cookie: jest.fn(), clearCookie: jest.fn() };

      controller = new AppController(
        prisma,
        {} as any,
        {} as any,
        {} as any,
        teams,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        tokenService,
      );
    });

    it('rejects registration with invalid email format', async () => {
      await expect(
        controller.register({ name: 'Test', email: 'not-an-email', password: 'password123' }, res),
      ).rejects.toThrow(BadRequestException);
      await expect(
        controller.register({ name: 'Test', email: 'user@', password: 'password123' }, res),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects registration with fake or disposable email domains', async () => {
      for (const fakeEmail of ['a@mailinator.com', 'b@tempmail.com', 'c@yopmail.com', 'd@example.com']) {
        await expect(
          controller.register({ name: 'Fake', email: fakeEmail, password: 'password123' }, res),
        ).rejects.toThrow('Disposable or fake email addresses are not allowed.');
      }
    });

    it('rejects registration with password shorter than 6 characters', async () => {
      await expect(
        controller.register({ name: 'Test', email: 'real@company.io', password: '123' }, res),
      ).rejects.toThrow('Password must be at least 6 characters long.');
    });

    it('creates new non-admin user with isApproved=false, withholds cookies, and asks to contact admin', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockResolvedValue({
        id: 'u-1',
        name: 'Khawar',
        email: 'khawar@soleset.io',
        role: 'USER',
        isApproved: false,
      });
      prisma.account.create.mockResolvedValue({});

      await expect(
        controller.register(
          { name: 'Khawar', email: '  Khawar@SoleSet.io ', password: 'strongPassword1!' },
          res,
        ),
      ).rejects.toThrow('Account created. Please contact an admin to approve your access.');

      expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { email: 'khawar@soleset.io' } });
      expect(prisma.user.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ email: 'khawar@soleset.io', isApproved: false }),
      });
      expect(res.cookie).not.toHaveBeenCalled();
    });

    it('blocks unapproved user from logging in until an admin approves them', async () => {
      const hashed = await argon2.hash('correct-password');
      prisma.user.findUnique.mockResolvedValue({
        id: 'u-1',
        name: 'Khawar',
        email: 'khawar@soleset.io',
        role: 'USER',
        isApproved: false,
        accounts: [{ password: hashed }],
      });

      await expect(
        controller.login({ email: 'khawar@soleset.io', password: 'correct-password' }, res),
      ).rejects.toThrow('Your account is pending approval. Please contact an admin to approve your access.');
      expect(res.cookie).not.toHaveBeenCalled();
    });

    it('allows admin to approve a user and then allows login', async () => {
      prisma.user.update = jest.fn().mockResolvedValue({ id: 'u-1', isApproved: true });
      jest.spyOn(controller as any, 'verifyAdmin').mockResolvedValue('admin-1');

      const approveRes = await controller.adminApproveUser('u-1', true, { headers: {}, cookies: {} } as any);
      expect(approveRes).toEqual({ success: true, isApproved: true });

      const hashed = await argon2.hash('correct-password');
      prisma.user.findUnique.mockResolvedValue({
        id: 'u-1',
        name: 'Khawar',
        email: 'khawar@soleset.io',
        role: 'USER',
        isApproved: true,
        accounts: [{ password: hashed }],
      });

      const loginRes = await controller.login({ email: 'khawar@soleset.io', password: 'correct-password' }, res);
      expect(loginRes.user.isApproved).toBe(true);
      expect(res.cookie).toHaveBeenCalledWith('kh_session', expect.any(String), expect.any(Object));
    });

    it('rejects fake login when user does not exist or password is wrong', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(
        controller.login({ email: 'ghost@soleset.io', password: 'password123' }, res),
      ).rejects.toThrow('Invalid email or password.');

      const hashed = await argon2.hash('correct-password');
      prisma.user.findUnique.mockResolvedValue({
        id: 'u-1',
        email: 'khawar@soleset.io',
        accounts: [{ password: hashed }],
      });
      await expect(
        controller.login({ email: 'khawar@soleset.io', password: 'wrong-password' }, res),
      ).rejects.toThrow('Invalid email or password.');
    });

    it('rejects fake login for OAuth-only accounts with no password', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'u-oauth',
        email: 'oauth@soleset.io',
        accounts: [{ providerId: 'github', password: null }],
      });
      await expect(
        controller.login({ email: 'oauth@soleset.io', password: 'any-password' }, res),
      ).rejects.toThrow('Invalid email or password.');
    });

    it('logs in valid user with case-insensitive normalized email and sets cookies', async () => {
      const hashed = await argon2.hash('correct-password');
      prisma.user.findUnique.mockResolvedValue({
        id: 'u-1',
        name: 'Khawar',
        email: 'khawar@soleset.io',
        role: 'USER',
        accounts: [{ password: hashed }],
      });

      const result = await controller.login(
        { email: '  KHAWAR@SoleSet.io ', password: 'correct-password' },
        res,
      );

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'khawar@soleset.io' },
        include: { accounts: true },
      });
      expect(result.user.email).toBe('khawar@soleset.io');
      expect(res.cookie).toHaveBeenCalledWith('kh_session', expect.any(String), expect.any(Object));
    });
  });
});
