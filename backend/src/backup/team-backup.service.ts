import {
  Injectable,
  Logger,
  BadRequestException,
  NotFoundException,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import * as crypto from 'crypto';
import * as zlib from 'zlib';
import { exec } from 'child_process';
import { promisify } from 'util';
import { SignJWT, jwtVerify } from 'jose';
import Redis from 'ioredis';
import { Client as PgClient } from 'pg';
import * as mysql from 'mysql2/promise';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3';
import { PrismaService } from '../prisma/prisma.service';
import { RbacService } from '../guards/rbac.service';
import { GithubAppService } from '../github-app/github-app.service';
import { StorageService } from '../storage/storage.service';

const execAsync = promisify(exec);

export type BackupProvider = 'GOOGLE_DRIVE' | 'GITHUB_RELEASE' | 'S3';

@Injectable()
export class TeamBackupService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TeamBackupService.name);
  private dailyTimer: NodeJS.Timeout | null = null;
  private isCronRunning = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly rbac: RbacService,
    private readonly githubApp: GithubAppService,
    private readonly storage: StorageService,
  ) {}

  onModuleInit() {
    const intervalMs = 24 * 60 * 60 * 1000;
    this.dailyTimer = setInterval(() => {
      void this.runScheduledTeamBackups();
    }, intervalMs);
  }

  onModuleDestroy() {
    if (this.dailyTimer) {
      clearInterval(this.dailyTimer);
      this.dailyTimer = null;
    }
  }

  // ── Encryption Helpers (AES-256-GCM) ─────────────────────────────────────────

  private getCipherKey(): Buffer {
    const secret =
      process.env.BACKUP_ENCRYPTION_KEY ||
      process.env.JWT_SECRET ||
      process.env.ADMIN_API_KEY ||
      'kh-cloud-team-backup-key';
    return crypto.createHash('sha256').update(secret).digest();
  }

  private encryptBuffer(plain: Buffer): Buffer {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.getCipherKey(), iv);
    const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
    const tag = cipher.getAuthTag();
    // Format: [12-byte IV][16-byte Tag][Ciphertext]
    return Buffer.concat([iv, tag, encrypted]);
  }

  private decryptBuffer(blob: Buffer): Buffer {
    if (blob.length < 29) {
      throw new BadRequestException('Corrupted backup archive.');
    }
    const iv = blob.subarray(0, 12);
    const tag = blob.subarray(12, 28);
    const ciphertext = blob.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', this.getCipherKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  }

  private encryptConfig(obj: any): string {
    return this.encryptBuffer(Buffer.from(JSON.stringify(obj), 'utf8')).toString('base64');
  }

  private decryptConfig<T = any>(encoded: string): T {
    const raw = this.decryptBuffer(Buffer.from(encoded, 'base64')).toString('utf8');
    return JSON.parse(raw) as T;
  }

  private getStateSecret(): Uint8Array {
    const secret = process.env.JWT_SECRET || 'kh-cloud-oauth-state-secret';
    return new TextEncoder().encode(secret);
  }

  // ── Listing Destinations & Snapshots ─────────────────────────────────────────

  async getTeamBackupOverview(userId: string, teamId: string) {
    if (!teamId) throw new BadRequestException('teamId is required.');
    await this.rbac.verifyTeamRole(userId, teamId, 'ADMIN');

    const [destinations, snapshots] = await Promise.all([
      (this.prisma as any).teamBackupDestination.findMany({
        where: { teamId },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          provider: true,
          label: true,
          enabled: true,
          scheduleEnabled: true,
          scheduleInterval: true,
          retentionCount: true,
          lastBackupAt: true,
          lastStatus: true,
          lastError: true,
          createdAt: true,
        },
      }),
      (this.prisma as any).teamBackupSnapshot.findMany({
        where: { teamId },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
    ]);

    return {
      destinations,
      snapshots,
      googleDriveConfigured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    };
  }

  async updateDestinationSchedule(
    userId: string,
    teamId: string,
    destinationId: string,
    body: { enabled?: boolean; scheduleEnabled?: boolean; scheduleInterval?: string; retentionCount?: number },
  ) {
    await this.rbac.verifyTeamRole(userId, teamId, 'ADMIN');
    const existing = await (this.prisma as any).teamBackupDestination.findFirst({
      where: { id: destinationId, teamId },
    });
    if (!existing) throw new NotFoundException('Backup destination not found.');

    return (this.prisma as any).teamBackupDestination.update({
      where: { id: destinationId },
      data: {
        ...(body.enabled !== undefined ? { enabled: Boolean(body.enabled) } : {}),
        ...(body.scheduleEnabled !== undefined ? { scheduleEnabled: Boolean(body.scheduleEnabled) } : {}),
        ...(body.scheduleInterval ? { scheduleInterval: String(body.scheduleInterval) } : {}),
        ...(body.retentionCount !== undefined
          ? { retentionCount: Math.max(1, Math.min(30, Number(body.retentionCount) || 7)) }
          : {}),
      },
      select: {
        id: true,
        provider: true,
        label: true,
        enabled: true,
        scheduleEnabled: true,
        scheduleInterval: true,
        retentionCount: true,
        lastBackupAt: true,
        lastStatus: true,
      },
    });
  }

  async disconnectDestination(userId: string, teamId: string, destinationId: string) {
    await this.rbac.verifyTeamRole(userId, teamId, 'ADMIN');
    const existing = await (this.prisma as any).teamBackupDestination.findFirst({
      where: { id: destinationId, teamId },
    });
    if (!existing) throw new NotFoundException('Backup destination not found.');
    await (this.prisma as any).teamBackupDestination.delete({ where: { id: destinationId } });
    return { success: true };
  }

  // ── Provider 1: Google Drive OAuth (15 GB Free) ──────────────────────────────

  async getGoogleDriveAuthUrl(userId: string, teamId: string, apiBase: string): Promise<string> {
    await this.rbac.verifyTeamRole(userId, teamId, 'ADMIN');
    const clientId = process.env.GOOGLE_CLIENT_ID || '';
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET || '';
    if (!clientId || !clientSecret) {
      throw new BadRequestException('Google OAuth is not configured on this server (missing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).');
    }

    const state = await new SignJWT({ userId, teamId, purpose: 'backup_gdrive' })
      .setProtectedHeader({ alg: 'HS256' })
      .setExpirationTime('15m')
      .sign(this.getStateSecret());

    const redirectUri = `${apiBase.replace(/\/+$/, '')}/api/backups/google-drive/callback`;
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email',
      access_type: 'offline',
      prompt: 'consent',
      state,
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async handleGoogleDriveCallback(code: string, state: string, apiBase: string) {
    if (!code || !state) {
      throw new BadRequestException('Missing code or state.');
    }
    const verified = await jwtVerify(state, this.getStateSecret());
    const payload = verified.payload as { userId?: string; teamId?: string; purpose?: string };
    if (payload.purpose !== 'backup_gdrive' || !payload.userId || !payload.teamId) {
      throw new BadRequestException('Invalid OAuth state.');
    }
    await this.rbac.verifyTeamRole(payload.userId, payload.teamId, 'ADMIN');

    const clientId = process.env.GOOGLE_CLIENT_ID || '';
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET || '';
    const redirectUri = `${apiBase.replace(/\/+$/, '')}/api/backups/google-drive/callback`;

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    }).then((r) => r.json());

    if (!tokenRes.access_token) {
      throw new BadRequestException(`Google Drive OAuth failed: ${tokenRes.error_description || 'unknown error'}`);
    }

    const userInfo = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenRes.access_token}` },
    }).then((r) => r.json());

    const email = userInfo.email || 'Google Drive';
    const expiresAt = Date.now() + (Number(tokenRes.expires_in) || 3500) * 1000;

    // Preserve existing refreshToken if Google omitted it on re-consent
    const existing = await (this.prisma as any).teamBackupDestination.findUnique({
      where: { teamId_provider: { teamId: payload.teamId, provider: 'GOOGLE_DRIVE' } },
    });
    const prevCfg = existing ? this.decryptConfig(existing.configEncrypted) : {};

    const configEncrypted = this.encryptConfig({
      accessToken: tokenRes.access_token,
      refreshToken: tokenRes.refresh_token || prevCfg.refreshToken || '',
      expiresAt,
      email,
      folderId: prevCfg.folderId || '',
    });

    await (this.prisma as any).teamBackupDestination.upsert({
      where: { teamId_provider: { teamId: payload.teamId, provider: 'GOOGLE_DRIVE' } },
      update: { label: email, configEncrypted, enabled: true, lastError: null },
      create: {
        teamId: payload.teamId,
        provider: 'GOOGLE_DRIVE',
        label: email,
        configEncrypted,
        enabled: true,
        scheduleEnabled: true,
        scheduleInterval: 'daily',
        retentionCount: 7,
      },
    });

    return { teamId: payload.teamId, email };
  }

  private async getValidGoogleDriveToken(dest: any): Promise<{ accessToken: string; folderId: string }> {
    const cfg = this.decryptConfig<{
      accessToken: string;
      refreshToken?: string;
      expiresAt?: number;
      email?: string;
      folderId?: string;
    }>(dest.configEncrypted);

    let accessToken = cfg.accessToken;
    if (!cfg.expiresAt || Date.now() > cfg.expiresAt - 60_000) {
      if (!cfg.refreshToken) {
        throw new BadRequestException('Google Drive token expired. Please reconnect Google Drive.');
      }
      const refreshRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: process.env.GOOGLE_CLIENT_ID || '',
          client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
          refresh_token: cfg.refreshToken,
          grant_type: 'refresh_token',
        }),
      }).then((r) => r.json());

      if (!refreshRes.access_token) {
        throw new BadRequestException('Failed to refresh Google Drive token. Please reconnect.');
      }
      accessToken = refreshRes.access_token;
      cfg.accessToken = accessToken;
      cfg.expiresAt = Date.now() + (Number(refreshRes.expires_in) || 3500) * 1000;
      await (this.prisma as any).teamBackupDestination.update({
        where: { id: dest.id },
        data: { configEncrypted: this.encryptConfig(cfg) },
      });
    }

    let folderId = cfg.folderId || '';
    if (!folderId) {
      folderId = await this.ensureGoogleDriveFolder(accessToken);
      cfg.folderId = folderId;
      await (this.prisma as any).teamBackupDestination.update({
        where: { id: dest.id },
        data: { configEncrypted: this.encryptConfig(cfg) },
      });
    }

    return { accessToken, folderId };
  }

  private async ensureGoogleDriveFolder(accessToken: string): Promise<string> {
    const query = encodeURIComponent("name='KH-Cloud-Backups' and mimeType='application/vnd.google-apps.folder' and trashed=false");
    const searchRes = await fetch(`https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    }).then((r) => r.json());

    if (Array.isArray(searchRes.files) && searchRes.files.length > 0) {
      return searchRes.files[0].id;
    }

    const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'KH-Cloud-Backups',
        mimeType: 'application/vnd.google-apps.folder',
      }),
    }).then((r) => r.json());

    if (!createRes.id) {
      throw new Error('Could not create KH-Cloud-Backups folder in Google Drive.');
    }
    return createRes.id;
  }

  private async uploadToGoogleDrive(
    accessToken: string,
    folderId: string,
    filename: string,
    buffer: Buffer,
  ): Promise<{ id: string; webViewLink?: string }> {
    const boundary = `kh_backup_${crypto.randomBytes(8).toString('hex')}`;
    const metadata = JSON.stringify({ name: filename, parents: [folderId] });
    const header = Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`,
      'utf8',
    );
    const footer = Buffer.from(`\r\n--${boundary}--`, 'utf8');
    const body = Buffer.concat([header, buffer, footer]);

    const res = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body,
      },
    );
    if (!res.ok) {
      throw new Error(`Google Drive upload failed (${res.status}): ${await res.text()}`);
    }
    return res.json();
  }

  // ── Provider 2: GitHub Private Repo Releases (Free) ──────────────────────────

  async connectGithubDestination(userId: string, teamId: string, repo: string) {
    await this.rbac.verifyTeamRole(userId, teamId, 'ADMIN');
    const cleanRepo = (repo || '').trim();
    if (!cleanRepo || !cleanRepo.includes('/')) {
      throw new BadRequestException('Repository must be in owner/repo format.');
    }

    const userInstalls = await (this.prisma.githubInstallation as any).findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });
    if (userInstalls.length === 0) {
      throw new BadRequestException('Please connect your GitHub App first in Projects.');
    }
    const owner = cleanRepo.split('/')[0].toLowerCase();
    const matched =
      userInstalls.find((i: any) => i.accountLogin?.toLowerCase() === owner) || userInstalls[0];

    // Verify we can read the repo
    await this.githubApp.fetchRepoContents(String(matched.installationId), cleanRepo, '');

    const configEncrypted = this.encryptConfig({
      repo: cleanRepo,
      installationId: String(matched.installationId),
    });

    return (this.prisma as any).teamBackupDestination.upsert({
      where: { teamId_provider: { teamId, provider: 'GITHUB_RELEASE' } },
      update: { label: cleanRepo, configEncrypted, enabled: true, lastError: null },
      create: {
        teamId,
        provider: 'GITHUB_RELEASE',
        label: cleanRepo,
        configEncrypted,
        enabled: true,
        scheduleEnabled: true,
        scheduleInterval: 'daily',
        retentionCount: 7,
      },
      select: {
        id: true,
        provider: true,
        label: true,
        enabled: true,
        scheduleEnabled: true,
        scheduleInterval: true,
        retentionCount: true,
      },
    });
  }

  private async uploadToGithubRelease(
    installationId: string,
    repo: string,
    filename: string,
    buffer: Buffer,
  ): Promise<{ remoteFileId: string; remoteUrl: string }> {
    const token = await this.githubApp.getInstallationToken(installationId);
    const tag = `kh-backup-${Date.now()}`;
    const releaseRes = await fetch(`https://api.github.com/repos/${repo}/releases`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'KH-Cloud-Backend',
      },
      body: JSON.stringify({
        tag_name: tag,
        name: `KH Cloud Snapshot (${new Date().toISOString()})`,
        body: 'Encrypted KH Cloud workspace backup snapshot.',
        draft: false,
        prerelease: true,
      }),
    });
    if (!releaseRes.ok) {
      throw new Error(`GitHub Release creation failed (${releaseRes.status}): ${await releaseRes.text()}`);
    }
    const release = await releaseRes.json();

    const uploadUrl = `https://uploads.github.com/repos/${repo}/releases/${release.id}/assets?name=${encodeURIComponent(filename)}`;
    const assetRes = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/octet-stream',
        'User-Agent': 'KH-Cloud-Backend',
      },
      body: new Uint8Array(buffer),
    });
    if (!assetRes.ok) {
      throw new Error(`GitHub Release asset upload failed (${assetRes.status}): ${await assetRes.text()}`);
    }
    const asset = await assetRes.json();
    return {
      remoteFileId: `${release.id}:${asset.id}`,
      remoteUrl: release.html_url,
    };
  }

  // ── Provider 3: BYO S3 / Cloudflare R2 / Backblaze B2 (10 GB Free) ───────────

  async connectS3Destination(
    userId: string,
    teamId: string,
    params: {
      endpoint: string;
      bucket: string;
      region?: string;
      accessKeyId: string;
      secretAccessKey: string;
      label?: string;
    },
  ) {
    await this.rbac.verifyTeamRole(userId, teamId, 'ADMIN');
    if (!params.endpoint || !params.bucket || !params.accessKeyId || !params.secretAccessKey) {
      throw new BadRequestException('endpoint, bucket, accessKeyId, and secretAccessKey are required.');
    }

    const cfg = {
      endpoint: params.endpoint.trim(),
      bucket: params.bucket.trim(),
      region: (params.region || 'auto').trim() || 'auto',
      accessKeyId: params.accessKeyId.trim(),
      secretAccessKey: params.secretAccessKey.trim(),
    };

    const client = new S3Client({
      endpoint: cfg.endpoint,
      region: cfg.region,
      credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
      forcePathStyle: true,
    });

    // Verify bucket access before saving
    await client.send(new ListObjectsV2Command({ Bucket: cfg.bucket, MaxKeys: 1 }));

    const label = params.label?.trim() || `${cfg.bucket} (${new URL(cfg.endpoint).hostname})`;
    const configEncrypted = this.encryptConfig(cfg);

    return (this.prisma as any).teamBackupDestination.upsert({
      where: { teamId_provider: { teamId, provider: 'S3' } },
      update: { label, configEncrypted, enabled: true, lastError: null },
      create: {
        teamId,
        provider: 'S3',
        label,
        configEncrypted,
        enabled: true,
        scheduleEnabled: true,
        scheduleInterval: 'daily',
        retentionCount: 7,
      },
      select: {
        id: true,
        provider: true,
        label: true,
        enabled: true,
        scheduleEnabled: true,
        scheduleInterval: true,
        retentionCount: true,
      },
    });
  }

  private getS3Client(cfg: any): S3Client {
    return new S3Client({
      endpoint: cfg.endpoint,
      region: cfg.region || 'auto',
      credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
      forcePathStyle: true,
    });
  }

  // ── Snapshot Builder, Backup Execution & Restore ─────────────────────────────

  private getInternalMinioClient(): S3Client | null {
    const endpoint =
      process.env.MINIO_INTERNAL_ENDPOINT ||
      process.env.STORAGE_ENDPOINT ||
      process.env.MINIO_ENDPOINT ||
      'http://minio:9000';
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
      return new S3Client({
        endpoint,
        region,
        credentials: { accessKeyId: accessKey, secretAccessKey: secretKey },
        forcePathStyle: true,
      });
    } catch {
      return null;
    }
  }

  private async buildTeamSnapshotBuffer(teamId: string): Promise<{
    filename: string;
    encryptedBuffer: Buffer;
    includes: string;
  }> {
    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      include: {
        projects: {
          include: {
            envVars: true,
            domains: true,
          },
        },
        databases: true,
        buckets: true,
        edgeFunctions: true,
        mailDomains: true,
      },
    });
    if (!team) throw new NotFoundException('Team not found.');

    const isProd = process.env.NODE_ENV === 'production';
    const dbDumps: Record<string, { type: string; format: string; data: string }> = {};
    for (const db of team.databases) {
      if (!db.dbName) continue;
      try {
        if (db.type === 'POSTGRESQL') {
          const pgUser = db.username || process.env.POSTGRES_USER || 'khclouduser';
          const pgPass = db.password || process.env.POSTGRES_PASSWORD || '';
          try {
            const { stdout } = await execAsync(
              `docker exec -e PGPASSWORD="${pgPass}" kh-cloud-postgres pg_dump -U "${pgUser}" "${db.dbName}"`,
              { maxBuffer: 25 * 1024 * 1024, timeout: 30000 },
            );
            if (stdout) {
              dbDumps[db.id] = { type: 'POSTGRESQL', format: 'sql', data: stdout };
              continue;
            }
          } catch {
            // Fallback to pure Node.js pg export
          }
          const pgHost = isProd ? 'postgres' : (process.env.POSTGRES_HOST || db.host || 'localhost');
          const client = new PgClient({
            host: pgHost,
            port: isProd ? 5432 : db.port,
            user: pgUser,
            password: pgPass,
            database: db.dbName,
            connectionTimeoutMillis: 5000,
          });
          await client.connect();
          try {
            const tablesRes = await client.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`);
            const tableData: Record<string, any[]> = {};
            for (const row of tablesRes.rows) {
              const tName = String(row.tablename).replace(/"/g, '""');
              const rowsRes = await client.query(`SELECT * FROM "${tName}" LIMIT 50000`);
              tableData[row.tablename] = rowsRes.rows;
            }
            dbDumps[db.id] = { type: 'POSTGRESQL', format: 'json-tables', data: JSON.stringify(tableData) };
          } finally {
            await client.end().catch(() => {});
          }
        } else if (db.type === 'MYSQL') {
          const myUser = db.username || 'root';
          const myPass = db.password || process.env.MYSQL_ROOT_PASSWORD || '';
          try {
            const { stdout } = await execAsync(
              `docker exec kh-cloud-mysql mysqldump -u"${myUser}" -p"${myPass}" "${db.dbName}"`,
              { maxBuffer: 25 * 1024 * 1024, timeout: 30000 },
            );
            if (stdout) {
              dbDumps[db.id] = { type: 'MYSQL', format: 'sql', data: stdout };
              continue;
            }
          } catch {
            // Fallback to pure Node.js mysql2 export
          }
          const myHost = isProd ? 'mysql' : (process.env.MYSQL_HOST || db.host || 'localhost');
          const conn = await mysql.createConnection({
            host: myHost,
            port: isProd ? 3306 : db.port,
            user: myUser,
            password: myPass,
            database: db.dbName,
            connectTimeout: 5000,
          });
          try {
            const [tables] = await conn.query('SHOW TABLES');
            const tableData: Record<string, any[]> = {};
            for (const row of tables as any[]) {
              const tName = String(Object.values(row)[0]);
              const [rows] = await conn.query(`SELECT * FROM \`${tName.replace(/`/g, '``')}\` LIMIT 50000`);
              tableData[tName] = rows as any[];
            }
            dbDumps[db.id] = { type: 'MYSQL', format: 'json-tables', data: JSON.stringify(tableData) };
          } finally {
            await conn.end().catch(() => {});
          }
        } else if (db.type === 'MONGODB') {
          const authPart = db.username
            ? `${encodeURIComponent(db.username)}:${encodeURIComponent(db.password || '')}@`
            : '';
          const uri = `mongodb://${authPart}127.0.0.1:27017/${db.dbName}?authSource=${db.dbName}`;
          const { stdout } = await execAsync(
            `docker exec kh-cloud-mongodb sh -c "mongodump --uri='${uri}' --archive --gzip | base64 | tr -d '\\n'"`,
            { maxBuffer: 25 * 1024 * 1024, timeout: 30000 },
          );
          if (stdout) dbDumps[db.id] = { type: 'MONGODB', format: 'archive-gz-base64', data: stdout.trim() };
        } else if (db.type === 'REDIS') {
          const redisHost = isProd ? 'redis' : (process.env.REDIS_HOST || db.host || 'localhost');
          const client = new Redis({
            host: redisHost,
            port: isProd ? 6379 : db.port,
            password: db.password || undefined,
            connectTimeout: 5000,
            maxRetriesPerRequest: 1,
          });
          try {
            const keys = await client.keys('*');
            const dumpMap: Record<string, string | null> = {};
            for (const k of keys.slice(0, 5000)) {
              const type = await client.type(k);
              if (type === 'string') dumpMap[k] = await client.get(k);
            }
            dbDumps[db.id] = { type: 'REDIS', format: 'json', data: JSON.stringify(dumpMap) };
          } finally {
            client.disconnect();
          }
        }
      } catch (err: any) {
        this.logger.warn(`Skipping live dump for DB ${db.name}: ${err.message}`);
      }
    }

    // Export team's S3/MinIO objects (capped at 100 MB uncompressed per snapshot for safety)
    const s3Objects: { bucketName: string; key: string; contentType: string; dataBase64: string }[] = [];
    const minio = this.getInternalMinioClient();
    let totalS3Bytes = 0;
    const MAX_S3_BACKUP_BYTES = 100 * 1024 * 1024;

    if (minio && Array.isArray(team.buckets) && team.buckets.length > 0) {
      for (const bucket of team.buckets) {
        if (totalS3Bytes >= MAX_S3_BACKUP_BYTES) break;
        const physicalBucket = this.storage.getPhysicalBucketName(bucket);
        try {
          const listed = await minio.send(new ListObjectsV2Command({ Bucket: physicalBucket, MaxKeys: 500 }));
          for (const obj of listed.Contents || []) {
            if (!obj.Key || obj.Key.endsWith('/')) continue;
            if (totalS3Bytes + (obj.Size || 0) > MAX_S3_BACKUP_BYTES) break;
            try {
              const res = await minio.send(new GetObjectCommand({ Bucket: physicalBucket, Key: obj.Key }));
              const chunks: Uint8Array[] = [];
              for await (const chunk of res.Body as any) chunks.push(chunk);
              const buf = Buffer.concat(chunks);
              totalS3Bytes += buf.length;
              s3Objects.push({
                bucketName: bucket.name,
                key: obj.Key,
                contentType: res.ContentType || 'application/octet-stream',
                dataBase64: buf.toString('base64'),
              });
            } catch {
              // Skip unreadable object
            }
          }
        } catch (err: any) {
          this.logger.warn(`Skipping S3 bucket ${bucket.name} in backup: ${err.message}`);
        }
      }
    }

    const payload = {
      version: 2,
      createdAt: new Date().toISOString(),
      team: { id: team.id, name: team.name, slug: team.slug },
      projects: team.projects.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        githubRepo: p.githubRepo,
        githubBranch: p.githubBranch,
        rootDirectory: p.rootDirectory,
        port: p.port,
        installCommand: p.installCommand,
        buildCommand: p.buildCommand,
        startCommand: p.startCommand,
        envVars: p.envVars.map((e) => ({ key: e.key, value: e.value, isSecret: e.isSecret })),
        domains: p.domains.map((d) => d.hostname),
      })),
      databases: team.databases.map((d) => ({
        id: d.id,
        name: d.name,
        type: d.type,
        dbName: d.dbName,
        port: d.port,
      })),
      dbDumps,
      edgeFunctions: (team.edgeFunctions || []).map((fn) => ({
        id: fn.id,
        name: fn.name,
        slug: fn.slug,
        code: fn.code,
        envVars: fn.envVars,
      })),
      mailDomains: (team.mailDomains || []).map((m) => ({ domain: m.domain })),
      s3Buckets: (team.buckets || []).map((b) => ({ name: b.name, isPublic: b.isPublic })),
      s3Objects,
    };

    const compressed = zlib.gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'), { level: 9 });
    const encryptedBuffer = this.encryptBuffer(compressed);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `kh-backup-${team.slug}-${stamp}.khbak`;

    const includesList = ['projects', 'envVars'];
    if (team.databases.length > 0) includesList.push('databases');
    if (Object.keys(dbDumps).length > 0) includesList.push('dbDumps');
    if ((team.edgeFunctions || []).length > 0) includesList.push('edgeFunctions');
    if (s3Objects.length > 0) includesList.push(`s3Files(${s3Objects.length})`);

    return { filename, encryptedBuffer, includes: includesList.join(',') };
  }

  async runTeamBackup(userId: string | null, teamId: string, destinationId?: string) {
    if (userId) {
      await this.rbac.verifyTeamRole(userId, teamId, 'ADMIN');
    }

    const destinations = await (this.prisma as any).teamBackupDestination.findMany({
      where: {
        teamId,
        enabled: true,
        ...(destinationId ? { id: destinationId } : {}),
      },
    });
    if (destinations.length === 0) {
      throw new BadRequestException('No backup destination connected. Connect Google Drive, GitHub, or S3/R2 first.');
    }

    const { filename, encryptedBuffer, includes } = await this.buildTeamSnapshotBuffer(teamId);
    const results: any[] = [];

    for (const dest of destinations) {
      try {
        let remoteFileId = '';
        let remoteUrl: string | null = null;

        if (dest.provider === 'GOOGLE_DRIVE') {
          const { accessToken, folderId } = await this.getValidGoogleDriveToken(dest);
          const uploaded = await this.uploadToGoogleDrive(accessToken, folderId, filename, encryptedBuffer);
          remoteFileId = uploaded.id;
          remoteUrl = uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.id}/view`;
        } else if (dest.provider === 'GITHUB_RELEASE') {
          const cfg = this.decryptConfig<{ repo: string; installationId: string }>(dest.configEncrypted);
          const uploaded = await this.uploadToGithubRelease(cfg.installationId, cfg.repo, filename, encryptedBuffer);
          remoteFileId = uploaded.remoteFileId;
          remoteUrl = uploaded.remoteUrl;
        } else if (dest.provider === 'S3') {
          const cfg = this.decryptConfig<any>(dest.configEncrypted);
          const s3 = this.getS3Client(cfg);
          const key = `kh-cloud-backups/${filename}`;
          await s3.send(
            new PutObjectCommand({
              Bucket: cfg.bucket,
              Key: key,
              Body: encryptedBuffer,
              ContentType: 'application/octet-stream',
            }),
          );
          remoteFileId = key;
          remoteUrl = null;
        }

        const snapshot = await (this.prisma as any).teamBackupSnapshot.create({
          data: {
            teamId,
            destinationId: dest.id,
            provider: dest.provider,
            filename,
            remoteFileId,
            remoteUrl,
            sizeBytes: encryptedBuffer.length,
            includes,
            status: 'SUCCESS',
          },
        });

        await (this.prisma as any).teamBackupDestination.update({
          where: { id: dest.id },
          data: { lastBackupAt: new Date(), lastStatus: 'SUCCESS', lastError: null },
        });

        await this.pruneOldSnapshots(dest);
        results.push(snapshot);
      } catch (err: any) {
        this.logger.error(`Backup failed for team ${teamId} (${dest.provider}): ${err.message}`);
        await (this.prisma as any).teamBackupDestination.update({
          where: { id: dest.id },
          data: { lastBackupAt: new Date(), lastStatus: 'FAILED', lastError: err.message },
        });
        throw err;
      }
    }

    return { success: true, snapshots: results };
  }

  private async pruneOldSnapshots(dest: any) {
    const retentionDays = Math.max(1, Number(dest.retentionCount) || 7);
    const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
    const all = await (this.prisma as any).teamBackupSnapshot.findMany({
      where: { destinationId: dest.id },
      orderBy: { createdAt: 'desc' },
    });
    // Always keep at least the latest snapshot; prune anything beyond retentionDays or > retentionDays count
    const toDelete = all.filter((snap: any, idx: number) => {
      if (idx === 0) return false;
      const ageExpired = new Date(snap.createdAt).getTime() < cutoff;
      return idx >= retentionDays || ageExpired;
    });
    for (const snap of toDelete) {
      try {
        await this.deleteRemoteSnapshot(dest, snap);
        await (this.prisma as any).teamBackupSnapshot.delete({ where: { id: snap.id } });
      } catch (err: any) {
        this.logger.warn(`Could not prune snapshot ${snap.id}: ${err.message}`);
      }
    }
  }

  private async deleteRemoteSnapshot(dest: any, snap: any) {
    if (dest.provider === 'GOOGLE_DRIVE') {
      const { accessToken } = await this.getValidGoogleDriveToken(dest);
      await fetch(`https://www.googleapis.com/drive/v3/files/${snap.remoteFileId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
    } else if (dest.provider === 'GITHUB_RELEASE') {
      const cfg = this.decryptConfig<{ repo: string; installationId: string }>(dest.configEncrypted);
      const token = await this.githubApp.getInstallationToken(cfg.installationId);
      const [releaseId] = String(snap.remoteFileId).split(':');
      await fetch(`https://api.github.com/repos/${cfg.repo}/releases/${releaseId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}`, 'User-Agent': 'KH-Cloud-Backend' },
      });
    } else if (dest.provider === 'S3') {
      const cfg = this.decryptConfig<any>(dest.configEncrypted);
      const s3 = this.getS3Client(cfg);
      await s3.send(new DeleteObjectCommand({ Bucket: cfg.bucket, Key: snap.remoteFileId }));
    }
  }

  async deleteSnapshot(userId: string, teamId: string, snapshotId: string) {
    await this.rbac.verifyTeamRole(userId, teamId, 'ADMIN');
    const snap = await (this.prisma as any).teamBackupSnapshot.findFirst({
      where: { id: snapshotId, teamId },
      include: { destination: true },
    });
    if (!snap) throw new NotFoundException('Snapshot not found.');
    if (snap.destination) {
      await this.deleteRemoteSnapshot(snap.destination, snap);
    }
    await (this.prisma as any).teamBackupSnapshot.delete({ where: { id: snap.id } });
    return { success: true };
  }

  private async downloadAndDecryptSnapshot(teamId: string, snapshotId: string): Promise<any> {
    const snap = await (this.prisma as any).teamBackupSnapshot.findFirst({
      where: { id: snapshotId, teamId },
      include: { destination: true },
    });
    if (!snap || !snap.destination) throw new NotFoundException('Snapshot or destination not found.');

    let encryptedBuffer: Buffer;
    const dest = snap.destination;

    if (dest.provider === 'GOOGLE_DRIVE') {
      const { accessToken } = await this.getValidGoogleDriveToken(dest);
      const res = await fetch(`https://www.googleapis.com/drive/v3/files/${snap.remoteFileId}?alt=media`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) throw new Error(`Failed to download from Google Drive (${res.status})`);
      encryptedBuffer = Buffer.from(await res.arrayBuffer());
    } else if (dest.provider === 'GITHUB_RELEASE') {
      const cfg = this.decryptConfig<{ repo: string; installationId: string }>(dest.configEncrypted);
      const token = await this.githubApp.getInstallationToken(cfg.installationId);
      const [, assetId] = String(snap.remoteFileId).split(':');
      const res = await fetch(`https://api.github.com/repos/${cfg.repo}/releases/assets/${assetId}`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/octet-stream',
          'User-Agent': 'KH-Cloud-Backend',
        },
      });
      if (!res.ok) throw new Error(`Failed to download from GitHub Release (${res.status})`);
      encryptedBuffer = Buffer.from(await res.arrayBuffer());
    } else {
      const cfg = this.decryptConfig<any>(dest.configEncrypted);
      const s3 = this.getS3Client(cfg);
      const out = await s3.send(new GetObjectCommand({ Bucket: cfg.bucket, Key: snap.remoteFileId }));
      const chunks: Uint8Array[] = [];
      for await (const chunk of out.Body as any) chunks.push(chunk);
      encryptedBuffer = Buffer.concat(chunks);
    }

    const compressed = this.decryptBuffer(encryptedBuffer);
    const json = zlib.gunzipSync(compressed).toString('utf8');
    return JSON.parse(json);
  }

  async inspectSnapshot(userId: string, teamId: string, snapshotId: string) {
    await this.rbac.verifyTeamRole(userId, teamId, 'ADMIN');
    const data = await this.downloadAndDecryptSnapshot(teamId, snapshotId);

    const projects = Array.isArray(data.projects)
      ? data.projects.map((p: any) => ({
          id: p.id,
          name: p.name,
          slug: p.slug,
          envCount: Array.isArray(p.envVars) ? p.envVars.length : 0,
        }))
      : [];

    const dbDumps = data.dbDumps || {};
    const databases = Array.isArray(data.databases)
      ? data.databases.map((d: any) => ({
          id: d.id,
          name: d.name,
          type: d.type,
          dbName: d.dbName,
          hasDump: Boolean(dbDumps[d.id]),
        }))
      : [];

    const bucketMap = new Map<string, { name: string; files: { key: string; sizeBytes: number }[] }>();
    if (Array.isArray(data.s3Buckets)) {
      for (const b of data.s3Buckets) {
        bucketMap.set(b.name, { name: b.name, files: [] });
      }
    }
    if (Array.isArray(data.s3Objects)) {
      for (const obj of data.s3Objects) {
        if (!bucketMap.has(obj.bucketName)) {
          bucketMap.set(obj.bucketName, { name: obj.bucketName, files: [] });
        }
        const approxBytes = obj.dataBase64 ? Math.floor((obj.dataBase64.length * 3) / 4) : 0;
        bucketMap.get(obj.bucketName)!.files.push({ key: obj.key, sizeBytes: approxBytes });
      }
    }

    const edgeFunctions = Array.isArray(data.edgeFunctions)
      ? data.edgeFunctions.map((fn: any) => ({
          id: fn.id,
          name: fn.name,
          slug: fn.slug,
          codeLength: typeof fn.code === 'string' ? fn.code.length : 0,
        }))
      : [];

    return {
      createdAt: data.createdAt,
      projects,
      databases,
      edgeFunctions,
      s3Buckets: Array.from(bucketMap.values()),
    };
  }

  async restoreSnapshot(
    userId: string,
    teamId: string,
    snapshotId: string,
    options?: {
      projectIds?: string[];
      databaseIds?: string[];
      edgeFunctionIds?: string[];
      bucketNames?: string[];
      s3Files?: { bucketName: string; key: string }[];
    },
  ) {
    await this.rbac.verifyTeamRole(userId, teamId, 'ADMIN');
    const data = await this.downloadAndDecryptSnapshot(teamId, snapshotId);

    const selectiveMode = Boolean(
      options &&
        (options.projectIds !== undefined ||
          options.databaseIds !== undefined ||
          options.edgeFunctionIds !== undefined ||
          options.bucketNames !== undefined ||
          options.s3Files !== undefined),
    );

    let restoredEnvCount = 0;
    const projectsMatched: string[] = [];

    if (Array.isArray(data.projects)) {
      for (const proj of data.projects) {
        if (selectiveMode && (!options?.projectIds || !options.projectIds.includes(proj.id))) {
          continue;
        }
        const existing = await this.prisma.project.findFirst({
          where: { teamId, OR: [{ id: proj.id }, { slug: proj.slug }] },
        });
        if (!existing) continue;
        projectsMatched.push(existing.name);
        if (Array.isArray(proj.envVars)) {
          for (const ev of proj.envVars) {
            await this.prisma.envVar.upsert({
              where: { projectId_key: { projectId: existing.id, key: ev.key } },
              update: { value: ev.value, isSecret: Boolean(ev.isSecret) },
              create: {
                projectId: existing.id,
                key: ev.key,
                value: ev.value,
                isSecret: Boolean(ev.isSecret),
              },
            });
            restoredEnvCount++;
          }
        }
      }
    }

    // Selective or full live Database dump restore
    let restoredDbCount = 0;
    const databasesRestored: string[] = [];
    const dbDumps = data.dbDumps || {};
    if (Array.isArray(data.databases)) {
      for (const dbSnap of data.databases) {
        if (selectiveMode && (!options?.databaseIds || !options.databaseIds.includes(dbSnap.id))) {
          continue;
        }
        const dump = dbDumps[dbSnap.id];
        if (!dump) continue;
        const targetDb = await this.prisma.databaseInstance.findFirst({
          where: { teamId, OR: [{ id: dbSnap.id }, { name: dbSnap.name }] },
        });
        if (!targetDb || !targetDb.host || !targetDb.dbName) continue;

        try {
          const dumpFormat = typeof dump === 'string' ? 'sql' : dump.format;
          const dumpData = typeof dump === 'string' ? dump : dump.data;
          const isProd = process.env.NODE_ENV === 'production';

          if (targetDb.type === 'POSTGRESQL' && dumpFormat === 'sql') {
            const pgUser = targetDb.username || process.env.POSTGRES_USER || 'khclouduser';
            const pgPass = targetDb.password || process.env.POSTGRES_PASSWORD || '';
            const { spawn } = await import('child_process');
            await new Promise<void>((resolve, reject) => {
              const child = spawn(
                'docker',
                ['exec', '-i', '-e', `PGPASSWORD=${pgPass}`, 'kh-cloud-postgres', 'psql', '-U', pgUser, targetDb.dbName!],
              );
              child.stdin.write(dumpData);
              child.stdin.end();
              child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`psql exited ${code}`))));
              child.on('error', reject);
            });
            restoredDbCount++;
            databasesRestored.push(targetDb.name);
          } else if (targetDb.type === 'POSTGRESQL' && dumpFormat === 'json-tables') {
            const tableData = JSON.parse(dumpData) as Record<string, any[]>;
            const pgHost = isProd ? 'postgres' : (process.env.POSTGRES_HOST || targetDb.host || 'localhost');
            const client = new PgClient({
              host: pgHost,
              port: isProd ? 5432 : targetDb.port,
              user: targetDb.username || process.env.POSTGRES_USER || 'khclouduser',
              password: targetDb.password || process.env.POSTGRES_PASSWORD || '',
              database: targetDb.dbName!,
            });
            await client.connect();
            try {
              for (const [tName, rows] of Object.entries(tableData)) {
                for (const row of rows) {
                  const cols = Object.keys(row);
                  if (cols.length === 0) continue;
                  const colSql = cols.map((c) => `"${c.replace(/"/g, '""')}"`).join(', ');
                  const valSql = cols.map((_, idx) => `$${idx + 1}`).join(', ');
                  await client.query(
                    `INSERT INTO "${tName.replace(/"/g, '""')}" (${colSql}) VALUES (${valSql}) ON CONFLICT DO NOTHING`,
                    cols.map((c) => row[c]),
                  );
                }
              }
            } finally {
              await client.end().catch(() => {});
            }
            restoredDbCount++;
            databasesRestored.push(targetDb.name);
          } else if (targetDb.type === 'MYSQL' && dumpFormat === 'sql') {
            const myUser = targetDb.username || 'root';
            const myPass = targetDb.password || process.env.MYSQL_ROOT_PASSWORD || '';
            const { spawn } = await import('child_process');
            await new Promise<void>((resolve, reject) => {
              const child = spawn('docker', [
                'exec',
                '-i',
                'kh-cloud-mysql',
                'mysql',
                `-u${myUser}`,
                `-p${myPass}`,
                targetDb.dbName!,
              ]);
              child.stdin.write(dumpData);
              child.stdin.end();
              child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`mysql exited ${code}`))));
              child.on('error', reject);
            });
            restoredDbCount++;
            databasesRestored.push(targetDb.name);
          } else if (targetDb.type === 'MYSQL' && dumpFormat === 'json-tables') {
            const tableData = JSON.parse(dumpData) as Record<string, any[]>;
            const myHost = isProd ? 'mysql' : (process.env.MYSQL_HOST || targetDb.host || 'localhost');
            const conn = await mysql.createConnection({
              host: myHost,
              port: isProd ? 3306 : targetDb.port,
              user: targetDb.username || 'root',
              password: targetDb.password || process.env.MYSQL_ROOT_PASSWORD || '',
              database: targetDb.dbName!,
            });
            try {
              for (const [tName, rows] of Object.entries(tableData)) {
                for (const row of rows) {
                  const cols = Object.keys(row);
                  if (cols.length === 0) continue;
                  const colSql = cols.map((c) => `\`${c.replace(/`/g, '``')}\``).join(', ');
                  const valSql = cols.map(() => '?').join(', ');
                  await conn.query(
                    `INSERT IGNORE INTO \`${tName.replace(/`/g, '``')}\` (${colSql}) VALUES (${valSql})`,
                    cols.map((c) => row[c]),
                  );
                }
              }
            } finally {
              await conn.end().catch(() => {});
            }
            restoredDbCount++;
            databasesRestored.push(targetDb.name);
          } else if (targetDb.type === 'MONGODB' && dumpFormat === 'archive-gz-base64') {
            const authPart = targetDb.username
              ? `${encodeURIComponent(targetDb.username)}:${encodeURIComponent(targetDb.password || '')}@`
              : '';
            const uri = `mongodb://${authPart}127.0.0.1:27017/${targetDb.dbName}?authSource=${targetDb.dbName}`;
            const { spawn } = await import('child_process');
            await new Promise<void>((resolve, reject) => {
              const child = spawn('docker', [
                'exec',
                '-i',
                'kh-cloud-mongodb',
                'mongorestore',
                `--uri=${uri}`,
                '--archive',
                '--gzip',
                '--drop',
              ]);
              child.stdin.write(Buffer.from(dumpData, 'base64'));
              child.stdin.end();
              child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`mongorestore exited ${code}`))));
              child.on('error', reject);
            });
            restoredDbCount++;
            databasesRestored.push(targetDb.name);
          } else if (targetDb.type === 'REDIS' && dumpFormat === 'json') {
            const entries = JSON.parse(dumpData) as Record<string, string | null>;
            const redisHost = isProd ? 'redis' : (process.env.REDIS_HOST || targetDb.host || 'localhost');
            const client = new Redis({
              host: redisHost,
              port: isProd ? 6379 : targetDb.port,
              password: targetDb.password || undefined,
              connectTimeout: 5000,
              maxRetriesPerRequest: 1,
            });
            try {
              for (const [k, v] of Object.entries(entries)) {
                if (v !== null) await client.set(k, v);
              }
            } finally {
              client.disconnect();
            }
            restoredDbCount++;
            databasesRestored.push(targetDb.name);
          }
        } catch (err: any) {
          this.logger.warn(`Could not restore DB ${targetDb.name}: ${err.message}`);
        }
      }
    }

    // Selective or full Edge Function code restore
    let restoredEdgeFnCount = 0;
    if (Array.isArray(data.edgeFunctions)) {
      for (const fn of data.edgeFunctions) {
        if (selectiveMode && (!options?.edgeFunctionIds || !options.edgeFunctionIds.includes(fn.id))) {
          continue;
        }
        try {
          await this.prisma.edgeFunction.upsert({
            where: { teamId_slug: { teamId, slug: fn.slug } },
            update: { name: fn.name, code: fn.code, envVars: fn.envVars || '{}' },
            create: {
              teamId,
              name: fn.name,
              slug: fn.slug,
              code: fn.code,
              envVars: fn.envVars || '{}',
            },
          });
          restoredEdgeFnCount++;
        } catch (err: any) {
          this.logger.warn(`Could not restore Edge Function ${fn.name}: ${err.message}`);
        }
      }
    }

    // Selective or full S3 bucket / individual file restore (re-creates bucket if accidentally deleted)
    let restoredS3Count = 0;
    const minio = this.getInternalMinioClient();
    const teamBuckets: { id: string; teamId: string; name: string }[] = await this.prisma.bucket.findMany({
      where: { teamId },
      select: { id: true, teamId: true, name: true },
    });
    const selectedBucketSet = new Set(options?.bucketNames || []);
    const selectedFileSet = new Set(
      (options?.s3Files || []).map((f) => `${f.bucketName}::${f.key}`),
    );

    const ensureTeamBucket = async (bucketName: string) => {
      let target = teamBuckets.find((b) => b.name === bucketName);
      if (!target) {
        const snapMeta = Array.isArray(data.s3Buckets)
          ? data.s3Buckets.find((b: any) => b.name === bucketName)
          : null;
        try {
          const created = await this.storage.createBucket(bucketName, Boolean(snapMeta?.isPublic), teamId);
          target = { id: created.id, teamId: created.teamId, name: created.name };
          teamBuckets.push(target);
        } catch (err: any) {
          this.logger.warn(`Could not recreate bucket ${bucketName}: ${err.message}`);
          return null;
        }
      }
      return target;
    };

    // Ensure selected (even empty) buckets exist
    if (Array.isArray(data.s3Buckets)) {
      for (const b of data.s3Buckets) {
        if (!selectiveMode || selectedBucketSet.has(b.name)) {
          await ensureTeamBucket(b.name);
        }
      }
    }

    if (minio && Array.isArray(data.s3Objects) && data.s3Objects.length > 0) {
      for (const obj of data.s3Objects) {
        if (selectiveMode) {
          const inBucket = selectedBucketSet.has(obj.bucketName);
          const isSpecificFile = selectedFileSet.has(`${obj.bucketName}::${obj.key}`);
          if (!inBucket && !isSpecificFile) continue;
        }
        const targetBucket = await ensureTeamBucket(obj.bucketName);
        if (!targetBucket || !obj.dataBase64) continue;
        try {
          const physicalBucket = this.storage.getPhysicalBucketName(targetBucket);
          await minio.send(
            new PutObjectCommand({
              Bucket: physicalBucket,
              Key: obj.key,
              Body: Buffer.from(obj.dataBase64, 'base64'),
              ContentType: obj.contentType || 'application/octet-stream',
            }),
          );
          restoredS3Count++;
        } catch (err: any) {
          this.logger.warn(`Could not restore S3 object ${obj.key}: ${err.message}`);
        }
      }
    }

    return {
      success: true,
      restoredProjects: projectsMatched,
      restoredEnvCount,
      restoredDbCount,
      databasesRestored,
      restoredEdgeFnCount,
      restoredS3Count,
      dbDumpsIncluded: Object.keys(data.dbDumps || {}).length,
    };
  }

  // ── Staggered Daily Queue (Zero CPU/Memory Spike) ────────────────────────────

  async runScheduledTeamBackups() {
    if (this.isCronRunning) return;
    this.isCronRunning = true;
    try {
      const enabled = await (this.prisma as any).teamBackupDestination.findMany({
        where: { enabled: true, scheduleEnabled: true },
        orderBy: { lastBackupAt: 'asc' },
      });
      for (const dest of enabled) {
        if (dest.scheduleInterval === 'manual') continue;
        if (dest.scheduleInterval === 'weekly' && dest.lastBackupAt) {
          const ageMs = Date.now() - new Date(dest.lastBackupAt).getTime();
          if (ageMs < 6.5 * 24 * 60 * 60 * 1000) continue;
        }
        try {
          await this.runTeamBackup(null, dest.teamId, dest.id);
        } catch (err: any) {
          this.logger.warn(`Scheduled backup failed for team ${dest.teamId}: ${err.message}`);
        }
        await new Promise((r) => setTimeout(r, 2000));
      }
    } finally {
      this.isCronRunning = false;
    }
  }
}
