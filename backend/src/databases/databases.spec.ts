import { BadRequestException, NotFoundException } from '@nestjs/common';
import { DatabasesService } from './databases.service';

jest.mock('../utils/discord-webhook', () => ({
  sendDiscordNotification: jest.fn().mockResolvedValue(undefined),
}));

describe('DatabasesService Suite', () => {
  let service: DatabasesService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      databaseInstance: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      auditLog: { create: jest.fn() },
    };
    service = new DatabasesService(prisma);
    jest.spyOn(service as any, 'provisionPostgresDatabase').mockResolvedValue(undefined);
    jest.spyOn(service as any, 'provisionMysqlDatabase').mockResolvedValue(undefined);
    jest.spyOn(service as any, 'provisionRedisDatabase').mockResolvedValue(undefined);
    jest.spyOn(service as any, 'provisionMongoDatabase').mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('rejects duplicate database names in the same team', async () => {
    prisma.databaseInstance.findFirst.mockResolvedValue({ id: 'db-existing' });
    await expect(
      service.createDatabase({ name: 'analytics', type: 'POSTGRESQL', teamId: 'team-1' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('provisions PostgreSQL on port 5432 with scoped credentials', async () => {
    prisma.databaseInstance.findFirst.mockResolvedValue(null);
    prisma.databaseInstance.create.mockImplementation(async ({ data }: any) => ({ ...data, status: 'CREATING' }));
    prisma.databaseInstance.update.mockImplementation(async ({ data }: any) => ({ id: 'db-1', ...data }));

    const db = await service.createDatabase({
      name: 'AnalyticsDB',
      type: 'POSTGRESQL',
      teamId: 'team-12345678',
    });

    expect(prisma.databaseInstance.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          port: 5432,
          type: 'POSTGRESQL',
          teamId: 'team-12345678',
        }),
      }),
    );
    const createdArgs = prisma.databaseInstance.create.mock.calls[0][0].data;
    expect(createdArgs.username.length).toBeLessThanOrEqual(28);
    expect(createdArgs.password.length).toBeGreaterThanOrEqual(32);
    expect(db).toBeDefined();
  });

  it('provisions MySQL on port 3306, Redis on port 6379, and MongoDB on port 27017', async () => {
    prisma.databaseInstance.findFirst.mockResolvedValue(null);
    prisma.databaseInstance.create.mockImplementation(async ({ data }: any) => data);
    prisma.databaseInstance.update.mockImplementation(async ({ data }: any) => data);

    await service.createDatabase({ name: 'shop', type: 'MYSQL', teamId: 'team-1' });
    expect(prisma.databaseInstance.create).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ port: 3306, type: 'MYSQL' }) }),
    );

    await service.createDatabase({ name: 'cache', type: 'REDIS', teamId: 'team-1' });
    expect(prisma.databaseInstance.create).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ port: 6379, type: 'REDIS', dbName: '0' }) }),
    );

    await service.createDatabase({ name: 'docs', type: 'MONGODB' as any, teamId: 'team-1' });
    expect(prisma.databaseInstance.create).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ port: 27017, type: 'MONGODB' }) }),
    );
  });

  it('lists databases scoped to teamId', async () => {
    prisma.databaseInstance.findMany.mockResolvedValue([{ id: 'db-1', name: 'pg1' }]);
    const list = await service.getDatabases('team-1');
    expect(list).toHaveLength(1);
    expect(prisma.databaseInstance.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { teamId: 'team-1' } }),
    );
  });

  it('throws NotFoundException when deleting a missing database', async () => {
    prisma.databaseInstance.findFirst.mockResolvedValue(null);
    await expect(service.deleteDatabase('missing-id', 'team-1')).rejects.toThrow(NotFoundException);
  });
});
