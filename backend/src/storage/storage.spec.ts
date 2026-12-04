import { BadRequestException, NotFoundException } from '@nestjs/common';
import { StorageService } from './storage.service';

describe('StorageService (S3 / MinIO) Suite', () => {
  let service: StorageService;
  let prisma: any;

  beforeEach(() => {
    jest.spyOn(StorageService.prototype as any, 'initS3').mockResolvedValue(undefined);
    prisma = {
      bucket: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      objectMetadata: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      storageBucketKey: {
        findUnique: jest.fn(),
        upsert: jest.fn(),
      },
      auditLog: { create: jest.fn() },
    };
    service = new StorageService(prisma);
    (service as any).s3Client = { send: jest.fn().mockResolvedValue({}) };
    (service as any).useMock = false;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('generates deterministic physical bucket names <= 63 chars', () => {
    const name = (service as any).getPhysicalBucketName({
      name: 'My_Assets_Bucket_With_A_Very_Long_Name_That_Exceeds_Standard_Limits',
      teamId: 'team-12345678',
    });
    expect(name.startsWith('kh-team123-')).toBe(true);
    expect(name.length).toBeLessThanOrEqual(63);
  });

  it('generates MinIO-compliant accessKey (3-20 chars) and secretKey (8-40 chars)', () => {
    const creds = (service as any).generateBucketCredentials('team-1234');
    expect(creds.accessKey.length).toBeGreaterThanOrEqual(3);
    expect(creds.accessKey.length).toBeLessThanOrEqual(20);
    expect(creds.secretKey.length).toBeGreaterThanOrEqual(8);
    expect(creds.secretKey.length).toBeLessThanOrEqual(40);
  });

  it('rejects invalid bucket names', async () => {
    await expect(service.createBucket('INVALID_NAME!', false, 'team-1')).rejects.toThrow(BadRequestException);
  });

  it('rejects duplicate bucket names in the same team', async () => {
    prisma.bucket.findFirst.mockResolvedValue({ id: 'b-1' });
    await expect(service.createBucket('assets', false, 'team-1')).rejects.toThrow(BadRequestException);
  });

  it('creates an S3 bucket and persists metadata', async () => {
    prisma.bucket.findFirst.mockResolvedValue(null);
    prisma.bucket.create.mockResolvedValue({
      id: 'b-1',
      name: 'assets',
      teamId: 'team-1',
      isPublic: false,
      sizeLimit: BigInt(5 * 1024 * 1024 * 1024),
      sizeUsed: BigInt(0),
    });
    jest.spyOn(service as any, 'runMinioMcScript').mockResolvedValue({ ok: false });

    const bucket = await service.createBucket('assets', false, 'team-1');
    expect(bucket.id).toBe('b-1');
    expect((service as any).s3Client.send).toHaveBeenCalled();
    expect(prisma.bucket.create).toHaveBeenCalled();
  });

  it('throws BadRequestException when deleting a missing bucket', async () => {
    prisma.bucket.findFirst.mockResolvedValue(null);
    await expect(service.deleteBucket('missing', 'team-1')).rejects.toThrow(BadRequestException);
  });

  it('lists files from S3/metadata and maps keys/sizes', async () => {
    prisma.bucket.findUnique.mockResolvedValue({
      id: 'b-1',
      name: 'assets',
      teamId: 'team-1',
    });
    prisma.objectMetadata.findMany.mockResolvedValue([
      { id: 'obj-1', key: 'logo.png', size: 1024, mimeType: 'image/png', updatedAt: new Date('2026-12-04T00:00:00Z') },
    ]);

    const res = await service.listFiles('b-1');
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({ key: 'logo.png', size: '1024' });
  });

  it('blocks path traversal keys in local storage fallback', () => {
    expect(() => (service as any).resolveSafeLocalFilePath('/tmp/kh-bucket', '../etc/passwd')).toThrow(
      BadRequestException,
    );
    expect(() => (service as any).resolveSafeLocalFilePath('/tmp/kh-bucket', 'a\0b')).toThrow(BadRequestException);
    expect(() => (service as any).resolveSafeLocalFilePath('/tmp/kh-bucket', '..')).toThrow(BadRequestException);
  });
});
