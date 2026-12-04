import { Injectable, BadRequestException, InternalServerErrorException, NotFoundException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  S3Client,
  CreateBucketCommand,
  DeleteBucketCommand,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3';
import sharp from 'sharp';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

function inferContentType(key: string, fallback = 'application/octet-stream'): string {
  const ext = path.extname(key).toLowerCase();
  const map: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.avif': 'image/avif',
    '.ico': 'image/x-icon',
    '.bmp': 'image/bmp',
    '.pdf': 'application/pdf',
    '.txt': 'text/plain; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.csv': 'text/csv; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.xml': 'application/xml',
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.ts': 'application/typescript; charset=utf-8',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.zip': 'application/zip',
    '.gz': 'application/gzip',
    '.tar': 'application/x-tar',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xls': 'application/vnd.ms-excel',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
  return map[ext] || fallback;
}

@Injectable()
export class StorageService {
  private s3Client: S3Client | null = null;
  private readonly logger = new Logger(StorageService.name);
  private useMock = false;
  private mockStoragePath = path.join(process.cwd(), 'local-storage');
  private readonly bucketLocks = new Map<string, Promise<void>>();

  /**
   * Resolves a local fallback file path and guarantees it cannot escape `bucketDir`.
   */
  private resolveSafeLocalFilePath(bucketDir: string, key: string): string {
    if (!key || key.includes('\0') || key === '.' || key === '..' || key.split(/[\\/]/).includes('..')) {
      throw new BadRequestException('Invalid object key: path traversal is not allowed.');
    }
    const safeName = key.replace(/[\\/]+/g, '_');
    const resolvedDir = path.resolve(bucketDir);
    const resolvedFile = path.resolve(resolvedDir, safeName);
    if (!resolvedFile.startsWith(resolvedDir + path.sep)) {
      throw new BadRequestException('Invalid object key: path escapes bucket directory.');
    }
    return resolvedFile;
  }

  constructor(private prisma: PrismaService) {
    this.initS3();
  }

  private async initS3() {
    let endpoint =
      process.env.MINIO_INTERNAL_ENDPOINT ||
      process.env.STORAGE_ENDPOINT ||
      process.env.MINIO_ENDPOINT ||
      'http://minio:9000';

    // If endpoint points to external domain in production Docker, route internally to minio container
    const baseDomain = process.env.BASE_DOMAIN || 'khawarahemad.com';
    if ((endpoint.includes(`storage.${baseDomain}`) || endpoint.includes(`s3.${baseDomain}`) || endpoint.includes('storage.khawarahemad.com') || endpoint.includes('s3.khawarahemad.com')) && process.env.NODE_ENV === 'production') {
      endpoint = 'http://minio:9000';
    }

    const accessKey =
      process.env.STORAGE_ACCESS_KEY ||
      process.env.MINIO_ACCESS_KEY ||
      process.env.MINIO_ROOT_USER ||
      'khcloudroot';

    const secretKey =
      process.env.STORAGE_SECRET_KEY ||
      process.env.MINIO_SECRET_KEY ||
      process.env.MINIO_ROOT_PASSWORD ||
      'khcloudrootpassword';

    const region =
      process.env.STORAGE_REGION ||
      process.env.MINIO_REGION ||
      'us-east-1';

    try {
      this.s3Client = new S3Client({
        endpoint,
        region,
        credentials: {
          accessKeyId: accessKey,
          secretAccessKey: secretKey,
        },
        forcePathStyle: true,
      });

      if (!fs.existsSync(this.mockStoragePath)) {
        fs.mkdirSync(this.mockStoragePath, { recursive: true });
      }

      // Quick healthcheck to verify S3 connection
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2000);
      await this.s3Client.send(new ListObjectsV2Command({ Bucket: 'healthcheck' }), {
        abortSignal: controller.signal,
      }).catch((e) => {
        if (e.name !== 'NoSuchBucket' && !e.message?.includes('NoSuchBucket')) {
          this.logger.warn(`MinIO connection note: ${e.message}`);
        }
      });
      clearTimeout(timeout);
    } catch (err) {
      this.useMock = true;
      this.logger.warn('Failed to connect to MinIO. Using local mock storage.');
    }
  }

  getPhysicalBucketName(bucket: { id: string; teamId: string; name: string }): string {
    const cleanName = bucket.name.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    const prefix = bucket.teamId ? bucket.teamId.substring(0, 8).toLowerCase().replace(/[^a-z0-9]/g, '') : 'kh';
    return `kh-${prefix}-${cleanName}`.substring(0, 63);
  }

  /**
   * Resolves MinIO root credentials and internal endpoint for `mc` admin commands.
   */
  private getMinioAdminConfig() {
    const rootUser =
      process.env.MINIO_ROOT_USER ||
      process.env.MINIO_ACCESS_KEY ||
      process.env.STORAGE_ACCESS_KEY ||
      'khcloudroot';

    const rootPassword =
      process.env.MINIO_ROOT_PASSWORD ||
      process.env.MINIO_SECRET_KEY ||
      process.env.STORAGE_SECRET_KEY ||
      'khcloudrootpassword';

    const minioHost = process.env.NODE_ENV === 'production' ? 'http://minio:9000' : 'http://localhost:9000';
    return { rootUser, rootPassword, minioHost };
  }

  /**
   * Executes a MinIO `mc` shell snippet via local `mc`, the `kh-cloud-minio` container, or host `mc`.
   */
  private async runMinioMcScript(
    buildScript: (mcHost: string, rootUser: string, rootPassword: string) => string,
  ): Promise<{ ok: boolean; via?: string }> {
    const { rootUser, rootPassword, minioHost } = this.getMinioAdminConfig();
    const { exec } = require('child_process');
    const util = require('util');
    const execAsync = util.promisify(exec);

    const hasLocalMc = await execAsync('which mc').catch(() => null);
    if (hasLocalMc && hasLocalMc.stdout?.trim()) {
      const script = buildScript(minioHost, rootUser, rootPassword);
      await execAsync(`sh -c "${script}"`, { timeout: 15000 });
      return { ok: true, via: 'local mc' };
    }

    const hasContainerMc = await execAsync('docker exec kh-cloud-minio which mc').catch(() => null);
    if (hasContainerMc && hasContainerMc.stdout?.trim()) {
      const script = buildScript('http://localhost:9000', rootUser, rootPassword);
      await execAsync(`docker exec kh-cloud-minio sh -c "${script}"`, { timeout: 15000 });
      return { ok: true, via: 'container mc' };
    }

    const hasHostMc = await execAsync('mc --version').catch(() => null);
    if (hasHostMc && hasHostMc.stdout?.trim()) {
      const script = buildScript(minioHost, rootUser, rootPassword);
      await execAsync(`sh -c "${script}"`, { timeout: 15000 });
      return { ok: true, via: 'host mc' };
    }

    return { ok: false };
  }

  /**
   * Generates a random MinIO-compatible S3 accessKey (3-20 chars) and secretKey (8-40 chars).
   */
  private generateBucketCredentials(teamId?: string) {
    // MinIO strictly requires access key length between 3 and 20 chars
    const cleanPrefix = teamId ? teamId.substring(0, 4).toLowerCase().replace(/[^a-z0-9]/g, '') : '';
    const accessKey = `kh_${cleanPrefix}${crypto.randomBytes(6).toString('hex')}`.substring(0, 20);
    // MinIO strictly requires secret key length between 8 and 40 chars
    const secretKey = `kh_sk_${crypto.randomBytes(16).toString('hex')}`;
    return { accessKey, secretKey };
  }

  /**
   * Serializes credential provisioning, reads, and rotations per bucket ID.
   */
  private async withBucketLock<T>(bucketId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.bucketLocks.get(bucketId) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = prev.catch(() => undefined).then(() => current);
    this.bucketLocks.set(bucketId, chained);

    await prev.catch(() => undefined);
    try {
      return await fn();
    } finally {
      release();
      if (this.bucketLocks.get(bucketId) === chained) {
        this.bucketLocks.delete(bucketId);
      }
    }
  }

  /**
   * Formats bucket S3 endpoint, quota, and credential metadata into the API response payload.
   */
  private formatBucketCredentialsResponse<TExtra extends Record<string, unknown> = Record<string, never>>(
    bucket: { id: string; name: string; teamId: string; sizeLimit: any; sizeUsed: any; isPublic: boolean },
    bucketKey: { accessKey: string; secretKey: string },
    extra?: TExtra,
  ) {
    const baseDomain = process.env.BASE_DOMAIN || 'khawarahemad.com';
    const s3Endpoint =
      process.env.NODE_ENV === 'production'
        ? `https://s3.${baseDomain}`
        : process.env.STORAGE_PUBLIC_ENDPOINT || 'http://localhost:9000';

    const region =
      process.env.STORAGE_REGION ||
      process.env.MINIO_REGION ||
      'us-east-1';

    return {
      bucketId: bucket.id,
      bucketName: bucket.name,
      physicalBucketName: this.getPhysicalBucketName(bucket),
      endpoint: s3Endpoint,
      region,
      accessKey: bucketKey.accessKey,
      secretKey: bucketKey.secretKey,
      forcePathStyle: true,
      sizeLimitBytes: Number(bucket.sizeLimit),
      sizeUsedBytes: Number(bucket.sizeUsed),
      sizeLimitFormatted: `${(Number(bucket.sizeLimit) / (1024 * 1024 * 1024)).toFixed(0)} GB`,
      isPublic: bucket.isPublic,
      ...(extra as TExtra),
    };
  }

  /**
   * Creates a bucket-scoped MinIO service account for the supplied S3 access and secret keys.
   */
  async provisionMinioServiceAccount(
    physicalBucketName: string,
    accessKey: string,
    secretKey: string,
  ): Promise<boolean> {
    const policy = JSON.stringify({
      Version: '2012-10-17',
      Statement: [
        {
          Effect: 'Allow',
          Action: ['s3:*'],
          Resource: [
            `arn:aws:s3:::${physicalBucketName}`,
            `arn:aws:s3:::${physicalBucketName}/*`,
          ],
        },
      ],
    });

    const policyBase64 = Buffer.from(policy).toString('base64');

    try {
      const result = await this.runMinioMcScript(
        (mcHost, rootUser, rootPassword) =>
          `echo '${policyBase64}' | base64 -d > /tmp/p_${accessKey}.json && mc alias set local ${mcHost} '${rootUser}' '${rootPassword}' && (mc admin user svcacct add local '${rootUser}' --access-key '${accessKey}' --secret-key '${secretKey}' --policy /tmp/p_${accessKey}.json || mc admin accesskey add local '${rootUser}' --access-key '${accessKey}' --secret-key '${secretKey}' --policy /tmp/p_${accessKey}.json) && rm -f /tmp/p_${accessKey}.json`,
      );
      if (result.ok) {
        this.logger.log(`Provisioned MinIO service account ${accessKey} for ${physicalBucketName} via ${result.via}`);
        return true;
      }
      return false;
    } catch (err: any) {
      if (
        err.stdout?.includes('already exists') ||
        err.stderr?.includes('already exists') ||
        err.message?.includes('already exists')
      ) {
        this.logger.log(`MinIO service account ${accessKey} already exists for ${physicalBucketName}`);
        return true;
      }
      this.logger.warn(`MinIO service account note for ${physicalBucketName}: ${err.message}`);
      return false;
    }
  }

  /**
   * Revokes an existing MinIO service account / access key during credential rotation.
   */
  async revokeMinioServiceAccount(accessKey: string): Promise<boolean> {
    const safeKey = accessKey.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeKey) return false;

    try {
      const result = await this.runMinioMcScript(
        (mcHost, rootUser, rootPassword) =>
          `mc alias set local ${mcHost} '${rootUser}' '${rootPassword}' && (mc admin user svcacct rm local '${safeKey}' || mc admin accesskey rm local '${safeKey}')`,
      );
      if (result.ok) {
        this.logger.log(`Revoked old MinIO service account ${safeKey} via ${result.via}`);
        return true;
      }
      return false;
    } catch (err: any) {
      this.logger.warn(`MinIO revoke note for ${safeKey}: ${err.message}`);
      return false;
    }
  }

  /**
   * Retrieves (or initializes/migrates if missing or length-invalid) S3 credentials for a bucket.
   */
  async getBucketCredentials(bucketId: string, teamId: string) {
    return this.withBucketLock(bucketId, async () => {
      const bucket = await this.prisma.bucket.findUnique({
        where: { id: bucketId },
      });
      if (!bucket) {
        throw new NotFoundException('Bucket not found.');
      }

      const physicalBucketName = this.getPhysicalBucketName(bucket);

      // If MinIO client is active, ensure the bucket exists
      if (!this.useMock && this.s3Client) {
        try {
          await this.s3Client.send(new CreateBucketCommand({ Bucket: physicalBucketName })).catch(() => {});
        } catch {}
      }

      // Find or create unique, isolated S3 credentials for this specific bucket
      let bucketKey = await this.prisma.bucketKey.findFirst({
        where: { bucketId },
      });

      if (!bucketKey) {
        const { accessKey, secretKey } = this.generateBucketCredentials(bucket.teamId);

        bucketKey = await this.prisma.bucketKey.create({
          data: {
            bucketId,
            name: 'Primary S3 Key',
            accessKey,
            secretKey,
            permission: 'READWRITE',
          },
        });

        // Register isolated service account in MinIO
        await this.provisionMinioServiceAccount(physicalBucketName, accessKey, secretKey);
      } else if (
        bucketKey.accessKey.length > 20 ||
        bucketKey.accessKey.length < 3 ||
        bucketKey.secretKey.length > 40 ||
        bucketKey.secretKey.length < 8
      ) {
        // Auto-migrate any existing keys that violate MinIO's 3-20 / 8-40 length constraints
        const { accessKey, secretKey } = this.generateBucketCredentials(bucket.teamId);
        const updatedAccessKey =
          bucketKey.accessKey.length > 20 || bucketKey.accessKey.length < 3 ? accessKey : bucketKey.accessKey;
        const updatedSecretKey =
          bucketKey.secretKey.length > 40 || bucketKey.secretKey.length < 8 ? secretKey : bucketKey.secretKey;

        bucketKey = await this.prisma.bucketKey.update({
          where: { id: bucketKey.id },
          data: {
            accessKey: updatedAccessKey,
            secretKey: updatedSecretKey,
          },
        });
        await this.provisionMinioServiceAccount(physicalBucketName, updatedAccessKey, updatedSecretKey);
      }

      return this.formatBucketCredentialsResponse(bucket, bucketKey);
    });
  }

  /**
   * Rotates S3 accessKey/secretKey for a bucket: confirms MinIO provisioning of the replacement
   * key and revocation of the old key before committing the updated record and audit log.
   */
  async rotateBucketCredentials(bucketId: string, actorUserId?: string) {
    return this.withBucketLock(bucketId, async () => {
      const bucket = await this.prisma.bucket.findUnique({
        where: { id: bucketId },
      });
      if (!bucket) {
        throw new NotFoundException('Bucket not found.');
      }

      const physicalBucketName = this.getPhysicalBucketName(bucket);
      if (!this.useMock && this.s3Client) {
        await this.s3Client.send(new CreateBucketCommand({ Bucket: physicalBucketName })).catch(() => {});
      }

      const existingKey = await this.prisma.bucketKey.findFirst({
        where: { bucketId },
      });
      const oldAccessKey = existingKey?.accessKey;

      const { accessKey, secretKey } = this.generateBucketCredentials(bucket.teamId);
      const provisioned = await this.provisionMinioServiceAccount(physicalBucketName, accessKey, secretKey);
      if (!provisioned) {
        throw new InternalServerErrorException(
          'Failed to provision replacement S3 credentials in MinIO; existing keys preserved.',
        );
      }

      if (oldAccessKey && oldAccessKey !== accessKey) {
        const revoked = await this.revokeMinioServiceAccount(oldAccessKey);
        if (!revoked) {
          // Clean up unused replacement key and preserve oldAccessKey in DB so retry remains actionable
          await this.revokeMinioServiceAccount(accessKey).catch(() => false);
          throw new InternalServerErrorException(
            'Failed to revoke previous S3 access key in MinIO; existing key record retained until removal succeeds.',
          );
        }
      }

      try {
        const bucketKey = await this.prisma.$transaction(async (tx) => {
          const saved = existingKey
            ? await tx.bucketKey.update({
                where: { id: existingKey.id },
                data: { accessKey, secretKey },
              })
            : await tx.bucketKey.create({
                data: {
                  bucketId,
                  name: 'Primary S3 Key',
                  accessKey,
                  secretKey,
                  permission: 'READWRITE',
                },
              });

          await tx.auditLog.create({
            data: {
              teamId: bucket.teamId,
              userId: actorUserId,
              action: 'STORAGE.ROTATE_CREDENTIALS',
              targetType: 'BUCKET',
              targetId: bucket.id,
              details: JSON.stringify({ name: bucket.name, synced: true }),
            },
          });

          return saved;
        });

        return this.formatBucketCredentialsResponse(bucket, bucketKey, { synced: true });
      } catch (err) {
        if (existingKey?.accessKey && existingKey?.secretKey) {
          await this.provisionMinioServiceAccount(
            physicalBucketName,
            existingKey.accessKey,
            existingKey.secretKey,
          ).catch(() => false);
        }
        await this.revokeMinioServiceAccount(accessKey).catch(() => false);
        throw err;
      }
    });
  }

  async createBucket(name: string, isPublic: boolean, teamId: string) {
    if (!/^[a-z0-9.-]{3,63}$/.test(name)) {
      throw new BadRequestException('Bucket name must be 3-63 characters, lowercase letters, numbers, dots, or hyphens.');
    }

    const existing = await this.prisma.bucket.findFirst({
      where: { teamId, name },
    });
    if (existing) {
      throw new BadRequestException('A bucket with this name already exists in your workspace.');
    }

    const bucket = await this.prisma.bucket.create({
      data: {
        name,
        isPublic,
        teamId,
        sizeUsed: BigInt(0),
        status: 'ACTIVE',
      },
    });

    const physicalName = this.getPhysicalBucketName(bucket);

    if (this.useMock) {
      const bucketDir = path.join(this.mockStoragePath, `${teamId}_${name}`);
      if (!fs.existsSync(bucketDir)) {
        fs.mkdirSync(bucketDir, { recursive: true });
      }
    } else {
      try {
        await this.s3Client!.send(new CreateBucketCommand({ Bucket: physicalName }));
      } catch (err) {
        this.logger.error(`MinIO createBucket error for ${physicalName}:`, err);
      }
    }

    await this.prisma.auditLog.create({
      data: {
        teamId,
        action: 'BUCKET.CREATE',
        targetType: 'BUCKET',
        targetId: bucket.id,
        details: JSON.stringify({ name, isPublic }),
      },
    });

    return {
      ...bucket,
      sizeLimit: bucket.sizeLimit.toString(),
      sizeUsed: bucket.sizeUsed.toString(),
    };
  }

  async getBuckets(teamId: string) {
    const buckets = await this.prisma.bucket.findMany({
      where: { teamId },
      include: {
        _count: {
          select: { objects: { where: { isFolder: false } } },
        },
      },
    });

    return buckets.map((b) => ({
      ...b,
      sizeLimit: b.sizeLimit.toString(),
      sizeUsed: b.sizeUsed.toString(),
      fileCount: b._count.objects,
    }));
  }

  async deleteBucket(id: string, teamId: string) {
    const bucket = await this.prisma.bucket.findFirst({
      where: { id, teamId },
    });

    if (!bucket) {
      throw new BadRequestException('Bucket not found.');
    }

    const fileCount = await this.prisma.objectMetadata.count({
      where: { bucketId: id, isFolder: false },
    });

    if (fileCount > 0) {
      throw new BadRequestException('Bucket must be empty before deleting.');
    }

    await this.prisma.bucket.delete({ where: { id } });

    const physicalName = this.getPhysicalBucketName(bucket);

    if (this.useMock) {
      const dir1 = path.join(this.mockStoragePath, `${bucket.teamId}_${bucket.name}`);
      const dir2 = path.join(this.mockStoragePath, bucket.name);
      if (fs.existsSync(dir1)) fs.rmSync(dir1, { recursive: true, force: true });
      if (fs.existsSync(dir2)) fs.rmSync(dir2, { recursive: true, force: true });
    } else {
      try {
        await this.s3Client!.send(new DeleteBucketCommand({ Bucket: physicalName }));
      } catch (err) {
        this.logger.error(`MinIO deleteBucket error for ${physicalName}:`, err);
      }
    }

    await this.prisma.auditLog.create({
      data: {
        teamId,
        action: 'BUCKET.DELETE',
        targetType: 'BUCKET',
        targetId: id,
        details: JSON.stringify({ name: bucket.name }),
      },
    });

    return { success: true };
  }

  async uploadFile(
    bucketId: string,
    key: string,
    fileBuffer: Buffer,
    contentType: string,
    fileName: string,
    teamId: string,
  ) {
    const bucket = await this.prisma.bucket.findUnique({
      where: { id: bucketId },
    });

    if (!bucket) {
      throw new BadRequestException('Bucket not found.');
    }

    let finalContentType = contentType;
    if (!finalContentType || finalContentType === 'application/octet-stream') {
      finalContentType = inferContentType(key || fileName);
    }

    const isFolderPlaceholder = key.endsWith('/') || fileName === '.placeholder';
    const fileSize = fileBuffer.length;

    const existingFile = await this.prisma.objectMetadata.findUnique({
      where: { bucketId_key: { bucketId, key } },
    });
    const oldSize = existingFile ? existingFile.size : BigInt(0);

    const projectedSize = bucket.sizeUsed - oldSize + BigInt(fileSize);
    if (projectedSize > bucket.sizeLimit) {
      throw new BadRequestException(
        `Upload exceeds bucket storage limit. Limit: ${(Number(bucket.sizeLimit) / (1024 * 1024)).toFixed(2)}MB, Projected: ${(Number(projectedSize) / (1024 * 1024)).toFixed(2)}MB.`,
      );
    }

    const physicalName = this.getPhysicalBucketName(bucket);

    // Save binary into S3 / MinIO or local fallback
    if (this.useMock) {
      const bucketDir = path.join(this.mockStoragePath, `${bucket.teamId}_${bucket.name}`);
      if (!fs.existsSync(bucketDir)) {
        fs.mkdirSync(bucketDir, { recursive: true });
      }
      const filePath = this.resolveSafeLocalFilePath(bucketDir, key);
      fs.writeFileSync(filePath, fileBuffer);
    } else {
      try {
        await this.s3Client!.send(
          new PutObjectCommand({
            Bucket: physicalName,
            Key: key,
            Body: fileBuffer,
            ContentType: finalContentType,
          }),
        );
      } catch (err: any) {
        this.logger.error(`MinIO putObject error for ${key}:`, err);
        // Fallback write to local storage to guarantee 0 data loss
        const bucketDir = path.join(this.mockStoragePath, `${bucket.teamId}_${bucket.name}`);
        if (!fs.existsSync(bucketDir)) {
          fs.mkdirSync(bucketDir, { recursive: true });
        }
        const filePath = this.resolveSafeLocalFilePath(bucketDir, key);
        fs.writeFileSync(filePath, fileBuffer);
      }
    }

    // Save metadata in SQLite
    const etag = Math.random().toString(36).substring(2, 15);
    const objectMeta = await this.prisma.objectMetadata.upsert({
      where: {
        bucketId_key: { bucketId, key },
      },
      update: {
        size: BigInt(fileSize),
        contentType: finalContentType,
        etag,
        updatedAt: new Date(),
      },
      create: {
        bucketId,
        key,
        size: BigInt(fileSize),
        contentType: finalContentType,
        etag,
        isFolder: isFolderPlaceholder,
        parentKey: this.getParentKey(key),
      },
    });

    // Update bucket size used
    const totalSize = await this.prisma.objectMetadata.aggregate({
      where: { bucketId },
      _sum: { size: true },
    });

    await this.prisma.bucket.update({
      where: { id: bucketId },
      data: { sizeUsed: totalSize._sum.size || BigInt(0) },
    });

    await this.prisma.auditLog.create({
      data: {
        teamId,
        action: 'BUCKET.FILE_UPLOAD',
        targetType: 'BUCKET',
        targetId: bucketId,
        details: JSON.stringify({ key, size: fileSize, contentType: finalContentType }),
      },
    });

    return {
      ...objectMeta,
      size: objectMeta.size.toString(),
    };
  }

  async getFile(bucketId: string, key: string) {
    const bucket = await this.prisma.bucket.findUnique({ where: { id: bucketId } });
    if (!bucket) throw new BadRequestException('Bucket not found.');

    const physicalName = this.getPhysicalBucketName(bucket);

    // 1. Try S3 / MinIO if not forced mock
    if (!this.useMock && this.s3Client) {
      try {
        const response = await this.s3Client.send(
          new GetObjectCommand({
            Bucket: physicalName,
            Key: key,
          }),
        );
        const streamToBuffer = (stream: any): Promise<Buffer> =>
          new Promise((resolve, reject) => {
            const chunks: any[] = [];
            stream.on('data', (chunk: any) => chunks.push(chunk));
            stream.on('error', reject);
            stream.on('end', () => resolve(Buffer.concat(chunks)));
          });
        return await streamToBuffer(response.Body);
      } catch (err: any) {
        // Fallback to check legacy bucket name in MinIO
        try {
          const legacyResponse = await this.s3Client.send(
            new GetObjectCommand({
              Bucket: bucket.name,
              Key: key,
            }),
          );
          const streamToBuffer = (stream: any): Promise<Buffer> =>
            new Promise((resolve, reject) => {
              const chunks: any[] = [];
              stream.on('data', (chunk: any) => chunks.push(chunk));
              stream.on('error', reject);
              stream.on('end', () => resolve(Buffer.concat(chunks)));
            });
          return await streamToBuffer(legacyResponse.Body);
        } catch {
          // Continue to local storage fallback
        }
      }
    }

    // 2. Check local storage
    const file1 = this.resolveSafeLocalFilePath(path.join(this.mockStoragePath, `${bucket.teamId}_${bucket.name}`), key);
    const file2 = this.resolveSafeLocalFilePath(path.join(this.mockStoragePath, bucket.name), key);
    if (fs.existsSync(file1)) return fs.readFileSync(file1);
    if (fs.existsSync(file2)) return fs.readFileSync(file2);

    throw new BadRequestException(`File "${key}" not found in storage.`);
  }

  async getFileByBucketName(bucketName: string, key: string, teamId?: string) {
    let bucket = null;
    if (teamId) {
      bucket = await this.prisma.bucket.findFirst({ where: { teamId, name: bucketName } });
    }
    if (!bucket) {
      bucket = await this.prisma.bucket.findFirst({ where: { name: bucketName } });
    }
    if (!bucket) throw new BadRequestException(`Bucket "${bucketName}" not found.`);
    const buffer = await this.getFile(bucket.id, key);
    return { bucket, buffer };
  }

  async deleteFile(bucketId: string, key: string, teamId: string) {
    const bucket = await this.prisma.bucket.findUnique({ where: { id: bucketId } });
    if (!bucket) throw new BadRequestException('Bucket not found.');

    const metadata = await this.prisma.objectMetadata.findUnique({
      where: { bucketId_key: { bucketId, key } },
    });

    if (!metadata) {
      throw new BadRequestException('File metadata not found.');
    }

    await this.prisma.objectMetadata.delete({
      where: { bucketId_key: { bucketId, key } },
    });

    const physicalName = this.getPhysicalBucketName(bucket);

    if (this.s3Client) {
      try {
        await this.s3Client.send(
          new DeleteObjectCommand({
            Bucket: physicalName,
            Key: key,
          }),
        );
      } catch (err) {
        this.logger.error(`MinIO deleteObject error for ${key}:`, err);
      }
    }

    const file1 = path.join(this.mockStoragePath, `${bucket.teamId}_${bucket.name}`, key.replace(/\//g, '_'));
    const file2 = path.join(this.mockStoragePath, bucket.name, key.replace(/\//g, '_'));
    if (fs.existsSync(file1)) fs.unlinkSync(file1);
    if (fs.existsSync(file2)) fs.unlinkSync(file2);

    // Update bucket size used
    const totalSize = await this.prisma.objectMetadata.aggregate({
      where: { bucketId },
      _sum: { size: true },
    });

    await this.prisma.bucket.update({
      where: { id: bucketId },
      data: { sizeUsed: totalSize._sum.size || BigInt(0) },
    });

    await this.prisma.auditLog.create({
      data: {
        teamId,
        action: 'BUCKET.FILE_DELETE',
        targetType: 'BUCKET',
        targetId: bucketId,
        details: JSON.stringify({ key }),
      },
    });

    return { success: true };
  }

  async listFiles(bucketId: string, prefix = '') {
    const bucket = await this.prisma.bucket.findUnique({ where: { id: bucketId } });
    if (bucket && !this.useMock && this.s3Client) {
      try {
        const physicalBucketName = this.getPhysicalBucketName(bucket);
        const s3Objects = await this.s3Client.send(
          new ListObjectsV2Command({
            Bucket: physicalBucketName,
            Prefix: prefix || undefined,
          }),
        );

        const s3Keys = new Set<string>();
        let totalSize = BigInt(0);

        if (s3Objects.Contents && s3Objects.Contents.length > 0) {
          for (const obj of s3Objects.Contents) {
            if (!obj.Key) continue;
            s3Keys.add(obj.Key);
            const size = BigInt(obj.Size || 0);
            totalSize += size;

            const existing = await this.prisma.objectMetadata.findUnique({
              where: { bucketId_key: { bucketId, key: obj.Key } },
            });
            if (!existing) {
              await this.prisma.objectMetadata.create({
                data: {
                  bucketId,
                  key: obj.Key,
                  size,
                  contentType: inferContentType(obj.Key),
                  etag: obj.ETag?.replace(/"/g, '') || '',
                  createdAt: obj.LastModified || new Date(),
                  updatedAt: obj.LastModified || new Date(),
                },
              });
            } else if (existing.size !== size) {
              await this.prisma.objectMetadata.update({
                where: { bucketId_key: { bucketId, key: obj.Key } },
                data: {
                  size,
                  etag: obj.ETag?.replace(/"/g, '') || existing.etag,
                  updatedAt: obj.LastModified || new Date(),
                },
              });
            }
          }
        }

        // If listing the entire bucket, prune DB entries that were deleted directly in S3
        if (!prefix) {
          const dbFiles = await this.prisma.objectMetadata.findMany({
            where: { bucketId },
            select: { key: true },
          });
          for (const dbF of dbFiles) {
            if (!s3Keys.has(dbF.key)) {
              await this.prisma.objectMetadata
                .delete({
                  where: { bucketId_key: { bucketId, key: dbF.key } },
                })
                .catch(() => {});
            }
          }

          // Update bucket sizeUsed
          await this.prisma.bucket
            .update({
              where: { id: bucketId },
              data: { sizeUsed: totalSize },
            })
            .catch(() => {});
        }
      } catch (err: any) {
        this.logger.warn(`Failed to sync S3 objects for bucket ${bucketId}: ${err.message}`);
      }
    }

    const files = await this.prisma.objectMetadata.findMany({
      where: {
        bucketId,
        key: prefix ? { startsWith: prefix } : undefined,
      },
      orderBy: { key: 'asc' },
    });

    return files.map((f) => ({
      ...f,
      size: f.size.toString(),
    }));
  }

  async generatePresignedUrl(bucketId: string, key: string, expiresIn = 3600) {
    const bucket = await this.prisma.bucket.findUnique({ where: { id: bucketId } });
    if (!bucket) throw new BadRequestException('Bucket not found.');

    const baseDomain = process.env.BASE_DOMAIN || 'khawarahemad.com';
    const host =
      process.env.NODE_ENV === 'production'
        ? `https://storage.${baseDomain}`
        : 'http://localhost:5000';

    if (bucket.isPublic) {
      return `${host}/${bucket.teamId}/${bucket.name}/${encodeURIComponent(key)}`;
    }

    const token = this.generateMockToken(bucketId, key, expiresIn);
    return `${host}/${bucket.teamId}/${bucket.name}/${encodeURIComponent(key)}?token=${token}`;
  }

  generateMockToken(bucketId: string, key: string, expiresIn = 3600): string {
    const { getJwtSecret } = require('../auth/token.service');
    const secret = getJwtSecret();
    const exp = Date.now() + expiresIn * 1000;
    const payload = `${bucketId}:${key}:${exp}`;
    const hmac = crypto
      .createHmac('sha256', secret)
      .update(payload)
      .digest('hex')
      .substring(0, 16);
    return Buffer.from(`${exp}:${hmac}`).toString('base64url');
  }

  verifyMockToken(bucketId: string, key: string, token: string): boolean {
    try {
      const { getJwtSecret } = require('../auth/token.service');
      const decoded = Buffer.from(token, 'base64url').toString('utf-8');
      const [expStr, hmac] = decoded.split(':');
      const exp = parseInt(expStr, 10);
      if (!exp || Date.now() > exp || !hmac) return false;
      const secret = getJwtSecret();
      const payload = `${bucketId}:${key}:${exp}`;
      const expectedHmac = crypto.createHmac('sha256', secret).update(payload).digest('hex').substring(0, 16);
      const a = Buffer.from(hmac, 'utf8');
      const b = Buffer.from(expectedHmac, 'utf8');
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    } catch {
      return false;
    }
  }

  private getParentKey(key: string): string | null {
    const parts = key.split('/');
    if (parts.length <= 1) return null;
    return parts.slice(0, -1).join('/') + '/';
  }
}
