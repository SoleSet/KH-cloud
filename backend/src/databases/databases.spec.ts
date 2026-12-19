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

  describe('MongoDB Studio & Query Support', () => {
    const mongoDb = {
      id: 'db-mongo-1',
      name: 'docs',
      type: 'MONGODB',
      teamId: 'team-1',
      dbName: 'docs_db',
      username: 'u_mongo',
      password: 'secret',
    };

    beforeEach(() => {
      prisma.databaseInstance.findFirst.mockResolvedValue(mongoDb);
    });

    it('lists MongoDB collections via getTables', async () => {
      jest.spyOn(service as any, 'execMongosh').mockResolvedValue('["orders","users"]');
      const tables = await service.getTables('db-mongo-1', 'team-1');
      expect(tables).toEqual(['orders', 'users']);
    });

    it('reads inferred MongoDB collection schema and documents', async () => {
      jest
        .spyOn(service as any, 'execMongosh')
        .mockResolvedValueOnce('{"columns":[{"cid":0,"name":"_id","type":"ObjectId","notnull":true,"pk":true},{"cid":1,"name":"name","type":"string","notnull":false,"pk":false}],"primaryKey":"_id"}')
        .mockResolvedValueOnce('{"rows":[{"_id":"65f000000000000000000001","name":"Alice"}],"columns":["_id","name"],"total":1}');

      const schema = await service.getTableSchema('db-mongo-1', 'team-1', 'users');
      expect(schema.primaryKey).toBe('_id');
      expect(schema.columns.map((c: any) => c.name)).toEqual(['_id', 'name']);

      const rowsRes = await service.getTableRows('db-mongo-1', 'team-1', 'users', 1, 50, '');
      expect(rowsRes.total).toBe(1);
      expect(rowsRes.rows[0].name).toBe('Alice');
    });

    it('runs MongoDB shell queries and document CRUD operations', async () => {
      jest
        .spyOn(service as any, 'execMongosh')
        .mockResolvedValueOnce('{"kind":"array","rows":[{"_id":"1","name":"Alice"}]}')
        .mockResolvedValueOnce('{"id":"65f000000000000000000002"}')
        .mockResolvedValueOnce('{"modifiedCount":1}')
        .mockResolvedValueOnce('{"deletedCount":1}');

      const qRes = await service.runQuery('db-mongo-1', 'team-1', 'db.users.find({}).toArray()');
      expect(qRes.success).toBe(true);
      expect(qRes.rows).toHaveLength(1);

      const ins = await service.insertRow('db-mongo-1', 'team-1', 'users', { name: 'Bob' });
      expect(ins.success).toBe(true);
      expect(ins.lastInsertRowid).toBe('65f000000000000000000002');

      const upd = await service.updateRow('db-mongo-1', 'team-1', 'users', '_id', '65f000000000000000000002', { name: 'Bobby' });
      expect(upd.affectedRows).toBe(1);

      const del = await service.deleteRow('db-mongo-1', 'team-1', 'users', '_id', '65f000000000000000000002');
      expect(del.affectedRows).toBe(1);
    });

    it('rejects invalid MongoDB collection names', async () => {
      await expect(service.getTableRows('db-mongo-1', 'team-1', 'system.users')).rejects.toThrow();
    });
  });
});
