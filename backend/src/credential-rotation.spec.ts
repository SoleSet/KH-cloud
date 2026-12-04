import * as crypto from 'crypto';
import {
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';

jest.mock('./utils/discord-webhook', () => ({
  sendDiscordNotification: jest.fn(),
}));

import { DatabasesService } from './databases/databases.service';
import { StorageService } from './storage/storage.service';
import { TeamsService } from './teams/teams.service';

describe('Credential Rotation Services', () => {
  describe('DatabasesService.createDatabase & rotateDatabasePassword', () => {
    const makePrisma = (dbRecord: any, peers: any[] = []) => {
      const prisma: any = {
        databaseInstance: {
          findFirst: jest.fn().mockResolvedValue(dbRecord),
          findUnique: jest.fn().mockResolvedValue(dbRecord),
          findMany: jest.fn().mockResolvedValue(peers),
          create: jest.fn().mockImplementation(async ({ data }) => ({ ...data })),
          update: jest.fn().mockImplementation(async ({ data }) => ({ ...dbRecord, ...data })),
        },
        auditLog: {
          create: jest.fn().mockResolvedValue({}),
        },
      };
      prisma.$transaction = jest.fn().mockImplementation(async (cb: any) => cb(prisma));
      return prisma;
    };

    it('isolates engine username and dbName by teamId and database ID on create', async () => {
      jest.useFakeTimers();
      try {
        const prismaA = makePrisma(null);
        const prismaB = makePrisma(null);
        const serviceA = new DatabasesService(prismaA as any);
        const serviceB = new DatabasesService(prismaB as any);
        jest.spyOn(serviceA, 'provisionMysqlDatabase').mockResolvedValue(true);
        jest.spyOn(serviceB, 'provisionMysqlDatabase').mockResolvedValue(true);

        const dbA = await serviceA.createDatabase({
          name: 'very-long-production-application-database',
          type: 'MYSQL',
          teamId: 'team-alpha-1234',
        });
        const dbB = await serviceB.createDatabase({
          name: 'very-long-production-application-database',
          type: 'MYSQL',
          teamId: 'team-beta-5678',
        });

        expect(dbA.username).not.toBe(dbB.username);
        expect(dbA.dbName).not.toBe(dbB.dbName);
        expect(dbA.username!.length).toBeLessThanOrEqual(32);
        expect(dbB.username!.length).toBeLessThanOrEqual(32);
        expect(dbA.dbName!.length).toBeLessThanOrEqual(63);
        jest.clearAllTimers();
      } finally {
        jest.useRealTimers();
      }
    });

    it('rotates isolated PostgreSQL database password and logs audit entry', async () => {
      const dbRecord = {
        id: 'db-1',
        name: 'app-pg',
        type: 'POSTGRESQL',
        host: 'app-pg.db.example.com',
        port: 5432,
        dbName: 'app_db',
        username: 'app_user',
        password: 'old-password',
        teamId: 'team-1',
      };
      const prisma = makePrisma(dbRecord);
      const service = new DatabasesService(prisma as any);
      jest.spyOn(service, 'provisionPostgresDatabase').mockResolvedValue(true);

      const res = await service.rotateDatabasePassword('db-1', 'user-1');

      expect(res.password).not.toBe('old-password');
      expect(res.password).toMatch(/^[a-f0-9]{64}$/);
      expect(res.synced).toBe(true);
      expect(service.provisionPostgresDatabase).toHaveBeenCalledWith('app_user', res.password, 'app_db');
      expect(prisma.databaseInstance.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'db-1' }, data: { password: res.password } }),
      );
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            teamId: 'team-1',
            userId: 'user-1',
            action: 'DATABASE.ROTATE_PASSWORD',
            targetId: 'db-1',
          }),
        }),
      );
    });

    it('throws InternalServerErrorException and leaves stored password unchanged if engine rotation fails', async () => {
      const dbRecord = {
        id: 'db-1',
        name: 'app-pg',
        type: 'POSTGRESQL',
        dbName: 'app_db',
        username: 'app_user',
        password: 'old-password',
        teamId: 'team-1',
      };
      const prisma = makePrisma(dbRecord);
      const service = new DatabasesService(prisma as any);
      jest.spyOn(service, 'provisionPostgresDatabase').mockResolvedValue(false);

      await expect(service.rotateDatabasePassword('db-1', 'user-1')).rejects.toThrow(InternalServerErrorException);
      expect(prisma.databaseInstance.update).not.toHaveBeenCalled();
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });

    it('restores prior engine password if database persistence fails after engine update', async () => {
      const dbRecord = {
        id: 'db-1',
        name: 'app-pg',
        type: 'POSTGRESQL',
        dbName: 'app_db',
        username: 'app_user',
        password: 'old-password',
        teamId: 'team-1',
      };
      const prisma = makePrisma(dbRecord);
      prisma.databaseInstance.update.mockRejectedValue(new Error('sqlite write failure'));
      const service = new DatabasesService(prisma as any);
      const provisionSpy = jest.spyOn(service, 'provisionPostgresDatabase').mockResolvedValue(true);

      await expect(service.rotateDatabasePassword('db-1', 'user-1')).rejects.toThrow('sqlite write failure');
      expect(provisionSpy).toHaveBeenCalledTimes(2);
      expect(provisionSpy).toHaveBeenLastCalledWith('app_user', 'old-password', 'app_db');
    });

    it('rejects password rotation for shared platform users (postgres/root/default)', async () => {
      const prisma = makePrisma({
        id: 'db-legacy',
        name: 'legacy',
        type: 'MYSQL',
        username: 'root',
        teamId: 'team-1',
      });
      const service = new DatabasesService(prisma as any);
      await expect(service.rotateDatabasePassword('db-legacy', 'user-1')).rejects.toThrow(BadRequestException);
    });

    it('throws NotFoundException when database does not exist', async () => {
      const prisma = makePrisma(null);
      const service = new DatabasesService(prisma as any);
      await expect(service.rotateDatabasePassword('missing', 'user-1')).rejects.toThrow(NotFoundException);
    });

    it('blocks rotation with ConflictException when another instance shares engine username or dbName', async () => {
      const dbRecord = {
        id: 'db-1',
        name: 'app',
        type: 'POSTGRESQL',
        host: 'app-team1-postgresql.db.example.com',
        port: 5432,
        dbName: 'app_db',
        username: 'app_user',
        password: 'old-password',
        teamId: 'team-1',
      };
      const prisma = makePrisma(dbRecord, [
        { id: 'db-2', username: 'app_user', dbName: 'other_db' },
      ]);
      const service = new DatabasesService(prisma as any);
      const provisionSpy = jest.spyOn(service, 'provisionPostgresDatabase').mockResolvedValue(true);

      await expect(service.rotateDatabasePassword('db-1', 'user-1')).rejects.toThrow(ConflictException);
      expect(provisionSpy).not.toHaveBeenCalled();
      expect(prisma.databaseInstance.update).not.toHaveBeenCalled();
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });

    it('allows Redis rotation when dbName 0 is shared but ACL username is isolated', async () => {
      const dbRecord = {
        id: 'redis-1',
        name: 'cache',
        type: 'REDIS',
        host: 'cache-team1-redis.db.example.com',
        port: 6379,
        dbName: '0',
        username: 'cache_team1_aa11bb_u',
        password: 'old-password',
        teamId: 'team-1',
      };
      const prisma = makePrisma(dbRecord, [
        { id: 'redis-2', username: 'cache_team2_cc22dd_u', dbName: '0' },
      ]);
      const service = new DatabasesService(prisma as any);
      jest.spyOn(service, 'provisionRedisDatabase').mockResolvedValue(true);

      const res = await service.rotateDatabasePassword('redis-1', 'user-1');
      expect(res.password).toMatch(/^[a-f0-9]{64}$/);
      expect(res.synced).toBe(true);
    });
  });

  describe('StorageService.rotateBucketCredentials', () => {
    const makeStorageFixtures = () => {
      const bucket = {
        id: 'bkt-1',
        name: 'uploads',
        teamId: 'team1234',
        sizeLimit: BigInt(5 * 1024 * 1024 * 1024),
        sizeUsed: BigInt(0),
        isPublic: false,
      };
      const existingKey = {
        id: 'bk-1',
        bucketId: 'bkt-1',
        accessKey: 'kh_oldaccesskey',
        secretKey: 'kh_sk_oldsecret',
      };
      const prisma: any = {
        bucket: { findUnique: jest.fn().mockResolvedValue(bucket) },
        bucketKey: {
          findFirst: jest.fn().mockResolvedValue(existingKey),
          update: jest.fn().mockImplementation(async ({ data }) => ({ ...existingKey, ...data })),
          create: jest.fn(),
        },
        auditLog: { create: jest.fn().mockResolvedValue({}) },
      };
      prisma.$transaction = jest.fn().mockImplementation(async (cb: any) => cb(prisma));

      const initSpy = jest.spyOn(StorageService.prototype as any, 'initS3').mockResolvedValue(undefined);
      const service = new StorageService(prisma as any);
      initSpy.mockRestore();
      (service as any).useMock = true;

      return { bucket, existingKey, prisma, service };
    };

    it('provisions new MinIO keys within length bounds, revokes old key, and logs audit entry', async () => {
      const { prisma, service } = makeStorageFixtures();
      jest.spyOn(service, 'provisionMinioServiceAccount').mockResolvedValue(true);
      jest.spyOn(service, 'revokeMinioServiceAccount').mockResolvedValue(true);

      const res = await service.rotateBucketCredentials('bkt-1', 'user-1');

      expect(res.accessKey).not.toBe('kh_oldaccesskey');
      expect(res.accessKey.length).toBeGreaterThanOrEqual(3);
      expect(res.accessKey.length).toBeLessThanOrEqual(20);
      expect(res.secretKey.length).toBeGreaterThanOrEqual(8);
      expect(res.secretKey.length).toBeLessThanOrEqual(40);
      expect(res.synced).toBe(true);
      expect(service.provisionMinioServiceAccount).toHaveBeenCalledWith(
        expect.any(String),
        res.accessKey,
        res.secretKey,
      );
      expect(service.revokeMinioServiceAccount).toHaveBeenCalledWith('kh_oldaccesskey');
      expect(prisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'STORAGE.ROTATE_CREDENTIALS',
            targetId: 'bkt-1',
          }),
        }),
      );
    });

    it('aborts without updating DB or revoking old key when MinIO provisioning returns false', async () => {
      const { prisma, service } = makeStorageFixtures();
      jest.spyOn(service, 'provisionMinioServiceAccount').mockResolvedValue(false);
      const revokeSpy = jest.spyOn(service, 'revokeMinioServiceAccount').mockResolvedValue(true);

      await expect(service.rotateBucketCredentials('bkt-1', 'user-1')).rejects.toThrow(InternalServerErrorException);
      expect(prisma.bucketKey.update).not.toHaveBeenCalled();
      expect(revokeSpy).not.toHaveBeenCalled();
    });

    it('retains old key record and rolls back unused replacement key if revoking old key fails', async () => {
      const { prisma, service } = makeStorageFixtures();
      const provisionSpy = jest.spyOn(service, 'provisionMinioServiceAccount').mockResolvedValue(true);
      const revokeSpy = jest
        .spyOn(service, 'revokeMinioServiceAccount')
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);

      await expect(service.rotateBucketCredentials('bkt-1', 'user-1')).rejects.toThrow(InternalServerErrorException);
      const newAccessKey = provisionSpy.mock.calls[0][1];
      expect(revokeSpy).toHaveBeenNthCalledWith(1, 'kh_oldaccesskey');
      expect(revokeSpy).toHaveBeenNthCalledWith(2, newAccessKey);
      expect(prisma.bucketKey.update).not.toHaveBeenCalled();
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });

    it('does not trigger background provisioning during regular getBucketCredentials reads', async () => {
      const { service } = makeStorageFixtures();
      const provisionSpy = jest.spyOn(service, 'provisionMinioServiceAccount').mockResolvedValue(true);

      const creds = await service.getBucketCredentials('bkt-1', 'team1234');
      expect(creds.accessKey).toBe('kh_oldaccesskey');
      expect(provisionSpy).not.toHaveBeenCalled();
    });
  });

  describe('TeamsService.rotateApiKeys', () => {
    it('replaces ANON and SERVICE_ROLE keys and writes auditLog inside one transaction', async () => {
      const createdRows: any[] = [];
      const tx = {
        apiKey: {
          deleteMany: jest.fn().mockResolvedValue({ count: 2 }),
          createMany: jest.fn().mockImplementation(async ({ data }) => {
            createdRows.push(...data);
            return { count: data.length };
          }),
        },
        auditLog: {
          create: jest.fn().mockResolvedValue({}),
        },
      };
      const prisma = {
        team: { findUnique: jest.fn().mockResolvedValue({ id: 'team-1', name: 'Core' }) },
        $transaction: jest.fn().mockImplementation(async (cb: any) => cb(tx)),
      };

      const service = new TeamsService(prisma as any);
      const rawKeys = await service.rotateApiKeys('team-1', 'user-1');

      expect(rawKeys).toHaveLength(2);
      const anon = rawKeys.find((k) => k.role === 'ANON')!;
      const srv = rawKeys.find((k) => k.role === 'SERVICE_ROLE')!;
      expect(anon.key).toMatch(/^kh_anon_[a-f0-9]{64}$/);
      expect(srv.key).toMatch(/^kh_service_[a-f0-9]{64}$/);

      expect(tx.apiKey.deleteMany).toHaveBeenCalledWith({
        where: { teamId: 'team-1', role: { in: ['ANON', 'SERVICE_ROLE'] } },
      });

      const storedAnon = createdRows.find((r) => r.role === 'ANON');
      const storedSrv = createdRows.find((r) => r.role === 'SERVICE_ROLE');
      expect(storedAnon.key).toBe(crypto.createHash('sha256').update(anon.key).digest('hex'));
      expect(storedSrv.key).toBe(crypto.createHash('sha256').update(srv.key).digest('hex'));
      expect(tx.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'TEAM.ROTATE_API_KEYS',
            teamId: 'team-1',
            userId: 'user-1',
          }),
        }),
      );
    });
  });
});
