import { Injectable, Logger, BadRequestException, ConflictException, InternalServerErrorException, NotFoundException, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { DatabaseType } from '@prisma/client';
import { sendDiscordNotification } from '../utils/discord-webhook';
import { Client as PgClient } from 'pg';
import * as mysql from 'mysql2/promise';
import * as crypto from 'crypto';
import Redis from 'ioredis';

@Injectable()
export class DatabasesService implements OnModuleInit {
  private readonly logger = new Logger(DatabasesService.name);
  private readonly engineUserLocks = new Map<string, Promise<void>>();

  constructor(private prisma: PrismaService) {}

  async onModuleInit() {
    // Automatically verify and provision all registered database instances on startup
    this.syncAllPostgresDatabases().catch((err) => {
      this.logger.warn(`Postgres initial sync note: ${err.message}`);
    });
    this.syncAllMysqlDatabases().catch((err) => {
      this.logger.warn(`MySQL initial sync note: ${err.message}`);
    });
    this.syncAllRedisDatabases().catch((err) => {
      this.logger.warn(`Redis initial sync note: ${err.message}`);
    });
    this.syncAllMongoDatabases().catch((err) => {
      this.logger.warn(`MongoDB initial sync note: ${err.message}`);
    });
  }

  async syncAllPostgresDatabases() {
    try {
      const postgresDbs = await this.prisma.databaseInstance.findMany({
        where: { type: 'POSTGRESQL' },
      });
      for (const db of postgresDbs) {
        if (db.username && db.password && db.dbName) {
          await this.provisionPostgresDatabase(db.username, db.password, db.dbName);
        }
      }
      this.logger.log(`Verified and synced ${postgresDbs.length} PostgreSQL instances in kh-cloud-postgres`);
    } catch (err: any) {
      this.logger.warn(`Failed to sync PostgreSQL instances: ${err.message}`);
    }
  }

  async syncAllMysqlDatabases() {
    try {
      const mysqlDbs = await this.prisma.databaseInstance.findMany({
        where: { type: 'MYSQL' },
      });
      for (const db of mysqlDbs) {
        if (db.username && db.password && db.dbName) {
          await this.provisionMysqlDatabase(db.username, db.password, db.dbName);
        }
      }
      this.logger.log(`Verified and synced ${mysqlDbs.length} MySQL instances in kh-cloud-mysql`);
    } catch (err: any) {
      this.logger.warn(`Failed to sync MySQL instances: ${err.message}`);
    }
  }

  async syncAllRedisDatabases() {
    try {
      const redisDbs = await this.prisma.databaseInstance.findMany({
        where: { type: 'REDIS' },
      });
      for (const db of redisDbs) {
        if (db.password) {
          await this.provisionRedisDatabase(db.username || 'default', db.password);
        }
      }
      this.logger.log(`Verified and synced ${redisDbs.length} Redis instances in kh-cloud-redis`);
    } catch (err: any) {
      this.logger.warn(`Failed to sync Redis instances: ${err.message}`);
    }
  }

  async syncAllMongoDatabases() {
    try {
      const mongoDbs = await this.prisma.databaseInstance.findMany({
        where: { type: 'MONGODB' as DatabaseType },
      });
      for (const db of mongoDbs) {
        if (db.username && db.password && db.dbName) {
          await this.provisionMongoDatabase(db.username, db.password, db.dbName);
        }
      }
      this.logger.log(`Verified and synced ${mongoDbs.length} MongoDB instances in kh-cloud-mongodb`);
    } catch (err: any) {
      this.logger.warn(`Failed to sync MongoDB instances: ${err.message}`);
    }
  }

  /**
   * Provisions a new isolated database instance (PostgreSQL, MySQL, or Redis) for a team.
   */
  async createDatabase(data: {
    name: string;
    type: DatabaseType;
    teamId: string;
    projectId?: string;
  }) {
    // Check if database with this name already exists in this team
    const existing = await this.prisma.databaseInstance.findFirst({
      where: { teamId: data.teamId, name: data.name },
    });
    if (existing) {
      throw new BadRequestException(`A database named "${data.name}" already exists in your team workspace.`);
    }

    const dbId = crypto.randomUUID();
    const cleanTeamId = (data.teamId || 'kh').toLowerCase().replace(/[^a-z0-9]/g, '') || 'kh';
    const teamPrefix = cleanTeamId.substring(0, 8);
    const idPrefix = dbId.toLowerCase().replace(/[^a-z0-9]/g, '').substring(0, 6);
    const cleanDbName = data.name.toLowerCase().replace(/[^a-z0-9]/g, '') || 'db';
    const baseDomain = process.env.BASE_DOMAIN || 'khawarahemad.com';
    const host = `${cleanDbName}-${teamPrefix}-${data.type.toLowerCase()}.db.${baseDomain}`;
    const port =
      data.type === 'POSTGRESQL'
        ? 5432
        : data.type === 'REDIS'
          ? 6379
          : data.type === ('MONGODB' as DatabaseType)
            ? 27017
            : 3306;
    // Scope engine credentials by both teamId and database ID (<= 28 chars for MySQL 32-char username limit)
    const username = `${cleanDbName.substring(0, 12)}_${cleanTeamId.substring(0, 6)}_${idPrefix}_u`;
    const password = crypto.randomBytes(32).toString('hex');
    const dbName = data.type === 'REDIS' ? '0' : `${cleanDbName.substring(0, 36)}_${cleanTeamId.substring(0, 6)}_${idPrefix}_db`;

    const db = await this.prisma.databaseInstance.create({
      data: {
        id: dbId,
        name: data.name,
        type: data.type,
        host,
        port,
        dbName,
        username,
        password,
        status: 'CREATING',
        teamId: data.teamId,
        projectId: data.projectId || null,
      },
    });

    await this.provisionDatabaseEngine(data.type, username, password, dbName);

    // Provision complete
    setTimeout(async () => {
      await this.prisma.databaseInstance.update({
        where: { id: db.id },
        data: { status: 'RUNNING' },
      });
      sendDiscordNotification(data.teamId, 'database', {
        title: `⚡ Database Online: ${db.name}`,
        description: `The **${db.type}** database **${db.name}** is now up and running!`,
        color: 2278750, // Green
        fields: [
          { name: 'Host', value: `\`${host}\``, inline: true },
          { name: 'Port', value: String(port), inline: true }
        ]
      });
    }, 5000);

    sendDiscordNotification(data.teamId, 'database', {
      title: `🗄️ Database Provisioning: ${db.name}`,
      description: `A new **${db.type}** database instance is being created.`,
      color: 3899904, // Blue
      fields: [
        { name: 'Name', value: db.name, inline: true },
        { name: 'Type', value: db.type, inline: true },
        { name: 'Host', value: `\`${host}\``, inline: false }
      ]
    });

    await this.prisma.auditLog.create({
      data: {
        teamId: data.teamId,
        action: 'DATABASE.CREATE',
        targetType: 'DATABASE',
        targetId: db.id,
        details: JSON.stringify({ name: db.name, type: db.type }),
      },
    });

    return db;
  }

  async getDatabases(teamId: string) {
    const dbs = await this.prisma.databaseInstance.findMany({
      where: { teamId },
      include: { project: true },
    });
    return dbs;
  }

  /**
   * Returns true if the username belongs to a shared platform-level account that must not be rotated.
   */
  private isManagedPlatformUser(type: DatabaseType, username?: string | null): boolean {
    const safeUser = (username || (type === 'REDIS' ? 'default' : '')).replace(/[^a-zA-Z0-9_]/g, '').toLowerCase();
    if (!safeUser) return true;
    if (type === 'POSTGRESQL') {
      const pgRoot = (process.env.POSTGRES_USER || 'khclouduser').toLowerCase();
      return safeUser === pgRoot || safeUser === 'postgres';
    }
    if (type === 'MYSQL') {
      return safeUser === 'root';
    }
    if (type === 'REDIS') {
      return safeUser === 'default';
    }
    if (type === ('MONGODB' as DatabaseType)) {
      const mongoRoot = (process.env.MONGO_USER || 'khclouduser').toLowerCase();
      return safeUser === 'root' || safeUser === mongoRoot;
    }
    return false;
  }

  /**
   * Serializes engine provisioning and rotation operations per engine user to prevent stale password writes.
   */
  private async withEngineUserLock<T>(
    type: DatabaseType,
    username: string | null | undefined,
    fallbackId: string,
    fn: () => Promise<T>,
  ): Promise<T> {
    const userKey = this.normalizeEngineIdentifier(username) || fallbackId;
    const lockKey = `${type}:${userKey}`;
    const prev = this.engineUserLocks.get(lockKey) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = prev.catch(() => undefined).then(() => current);
    this.engineUserLocks.set(lockKey, chained);

    await prev.catch(() => undefined);
    try {
      return await fn();
    } finally {
      release();
      if (this.engineUserLocks.get(lockKey) === chained) {
        this.engineUserLocks.delete(lockKey);
      }
    }
  }

  /**
   * Applies database role and schema provisioning on the target database engine container.
   */
  private async provisionDatabaseEngine(
    type: DatabaseType,
    username?: string | null,
    password?: string | null,
    dbName?: string | null,
  ): Promise<boolean> {
    if (type === 'POSTGRESQL') {
      return this.provisionPostgresDatabase(username, password, dbName);
    }
    if (type === 'MYSQL') {
      return this.provisionMysqlDatabase(username, password, dbName);
    }
    if (type === 'REDIS') {
      return this.provisionRedisDatabase(username || 'default', password);
    }
    if (type === ('MONGODB' as DatabaseType)) {
      return this.provisionMongoDatabase(username, password, dbName);
    }
    return false;
  }

  /**
   * Retrieves database connection credentials, ensuring the engine role matches the latest stored record.
   */
  async getDatabaseCredentials(id: string, teamId: string) {
    const initial = await this.prisma.databaseInstance.findFirst({
      where: { id, teamId },
    });
    if (!initial) throw new NotFoundException('Database not found.');

    return this.withEngineUserLock(initial.type, initial.username, initial.id, async () => {
      const db = await this.prisma.databaseInstance.findFirst({
        where: { id, teamId },
      });
      if (!db) throw new NotFoundException('Database not found.');
      await this.provisionDatabaseEngine(db.type, db.username, db.password, db.dbName);
      return {
        host: db.host,
        port: db.port,
        username: db.username,
        password: db.password,
      };
    });
  }

  /**
   * Normalizes an engine identifier using the same character set enforced during provisioning.
   */
  private normalizeEngineIdentifier(value?: string | null): string {
    return (value || '').replace(/[^a-zA-Z0-9_]/g, '').toLowerCase();
  }

  /**
   * Blocks credential rotation if another database instance of the same engine shares the
   * normalized engine username or (for SQL engines) database name.
   */
  private async assertIsolatedEngineIdentity(db: {
    id: string;
    type: DatabaseType;
    username?: string | null;
    dbName?: string | null;
  }): Promise<void> {
    const targetUser = this.normalizeEngineIdentifier(db.username);
    const targetDbName = db.type === 'REDIS' ? '' : this.normalizeEngineIdentifier(db.dbName);

    const peers = await this.prisma.databaseInstance.findMany({
      where: { type: db.type, id: { not: db.id } },
      select: { id: true, username: true, dbName: true },
    });

    const hasCollision = peers.some((peer) => {
      const peerUser = this.normalizeEngineIdentifier(peer.username);
      if (targetUser && peerUser === targetUser) return true;
      if (db.type !== 'REDIS' && targetDbName) {
        return this.normalizeEngineIdentifier(peer.dbName) === targetDbName;
      }
      return false;
    });

    if (hasCollision) {
      throw new ConflictException(
        'Cannot rotate password because this database shares an engine username or database name with another instance. Resolve the collision or migrate to isolated database credentials first.',
      );
    }
  }

  /**
   * Generates a new random password for an isolated database user, updates the live engine,
   * persists the change atomically with an audit log, and rolls back the engine on DB failure.
   */
  async rotateDatabasePassword(id: string, actorUserId?: string) {
    const initial = await this.prisma.databaseInstance.findUnique({
      where: { id },
      include: { project: true },
    });
    if (!initial) throw new NotFoundException('Database not found.');

    return this.withEngineUserLock(initial.type, initial.username, initial.id, async () => {
      const db = await this.prisma.databaseInstance.findUnique({
        where: { id },
        include: { project: true },
      });
      if (!db) throw new NotFoundException('Database not found.');

      if (this.isManagedPlatformUser(db.type, db.username)) {
        throw new BadRequestException(
          'Cannot rotate password for a shared platform default user. Provision a dedicated database instance.',
        );
      }

      await this.assertIsolatedEngineIdentity(db);

      const newPassword = crypto.randomBytes(32).toString('hex');
      const synced = await this.provisionDatabaseEngine(db.type, db.username, newPassword, db.dbName);
      if (!synced) {
        throw new InternalServerErrorException(
          'Failed to update password in database engine; existing password preserved.',
        );
      }

      try {
        const updated = await this.prisma.$transaction(async (tx) => {
          const saved = await tx.databaseInstance.update({
            where: { id },
            data: { password: newPassword },
            include: { project: true },
          });

          await tx.auditLog.create({
            data: {
              teamId: db.teamId,
              userId: actorUserId,
              action: 'DATABASE.ROTATE_PASSWORD',
              targetType: 'DATABASE',
              targetId: db.id,
              details: JSON.stringify({ name: db.name, type: db.type, synced: true }),
            },
          });

          return saved;
        });

        return {
          ...updated,
          synced: true,
        };
      } catch (err) {
        // Restore prior engine password if DB persistence fails so stored & live credentials match
        if (db.password) {
          const restored = await this.provisionDatabaseEngine(db.type, db.username, db.password, db.dbName);
          if (!restored) {
            this.logger.error(`Failed to restore previous engine password for database ${db.id} after persistence error`);
          }
        }
        throw err;
      }
    });
  }

  async deleteDatabase(id: string, teamId: string) {
    const db = await this.prisma.databaseInstance.findFirst({
      where: { id, teamId },
    });
    if (!db) throw new NotFoundException('Database not found.');

    await this.prisma.databaseInstance.delete({ where: { id } });

    await this.prisma.auditLog.create({
      data: {
        teamId,
        action: 'DATABASE.DELETE',
        targetType: 'DATABASE',
        targetId: id,
        details: JSON.stringify({ name: db.name, type: db.type }),
      },
    });

    return { success: true };
  }

  private getPgClient(db: { dbName?: string | null; username?: string | null; password?: string | null }): PgClient {
    const isProd = process.env.NODE_ENV === 'production';
    const host = isProd ? 'postgres' : (process.env.POSTGRES_HOST || 'localhost');
    const port = parseInt(process.env.POSTGRES_PORT || '5432', 10);
    const user = db.username || process.env.POSTGRES_USER || 'khclouduser';
    const password = db.password || process.env.POSTGRES_PASSWORD || 'khcloudpassword';
    const database = db.dbName || 'postgres';

    return new PgClient({
      host,
      port,
      user,
      password,
      database,
      statement_timeout: 10000,
    });
  }

  private async getMysqlConnection(db: { dbName?: string | null; username?: string | null; password?: string | null }) {
    const isProd = process.env.NODE_ENV === 'production';
    const host = isProd ? 'mysql' : (process.env.MYSQL_HOST || 'localhost');
    const port = parseInt(process.env.MYSQL_PORT || '3306', 10);
    const user = db.username || process.env.MYSQL_USER || 'khclouduser';
    const password = db.password || process.env.MYSQL_PASSWORD || 'khcloudpassword';
    const database = db.dbName || undefined;

    return await mysql.createConnection({
      host,
      port,
      user,
      password,
      database,
      connectTimeout: 8000,
      multipleStatements: true,
    });
  }

  private getRedisClient(db: { username?: string | null; password?: string | null; port?: number | null }) {
    const isProd = process.env.NODE_ENV === 'production';
    const host = isProd ? 'redis' : (process.env.REDIS_HOST || 'localhost');
    const port = parseInt(process.env.REDIS_PORT || '6379', 10);
    const username = db.username || undefined;
    const password = db.password || undefined;

    return new Redis({
      host,
      port,
      username: username && username !== 'default' ? username : undefined,
      password: password || undefined,
      connectTimeout: 5000,
      lazyConnect: false,
      maxRetriesPerRequest: 1,
    });
  }

  private validateIdentifier(name: string, label = 'Identifier') {
    if (!name || typeof name !== 'string' || !/^[a-zA-Z0-9_]{1,64}$/.test(name)) {
      throw new BadRequestException(`Invalid ${label} "${name}". Only alphanumeric characters and underscores are allowed (1-64 chars).`);
    }
    return `"${name.replace(/"/g, '""')}"`;
  }

  private validateMysqlIdentifier(name: string, label = 'Identifier') {
    if (!name || typeof name !== 'string' || !/^[a-zA-Z0-9_]{1,64}$/.test(name)) {
      throw new BadRequestException(`Invalid ${label} "${name}". Only alphanumeric characters and underscores are allowed (1-64 chars).`);
    }
    return `\`${name.replace(/`/g, '``')}\``;
  }

  private buildPgWhereClause(filterStr: string): { clause: string; params: any[] } {
    if (!filterStr || !filterStr.trim()) return { clause: '', params: [] };
    try {
      const filters = JSON.parse(filterStr);
      if (!Array.isArray(filters) || filters.length === 0) return { clause: '', params: [] };
      
      const allowedOps = ['=', '!=', '>', '<', '>=', '<=', 'LIKE', 'ILIKE'];
      const clauses: string[] = [];
      const params: any[] = [];
      
      for (const f of filters) {
        if (!f.column || typeof f.column !== 'string' || !/^[a-zA-Z0-9_]{1,64}$/.test(f.column)) {
          throw new BadRequestException('Invalid column name in filter.');
        }
        if (!f.op || typeof f.op !== 'string' || !allowedOps.includes(f.op.toUpperCase())) {
          throw new BadRequestException('Invalid operator in filter.');
        }
        params.push(f.value);
        clauses.push(`"${f.column}" ${f.op.toUpperCase()} $${params.length}`);
      }
      
      return { clause: `WHERE ${clauses.join(' AND ')}`, params };
    } catch (e: any) {
      if (e instanceof BadRequestException) throw e;
      throw new BadRequestException('Filter must be a valid JSON array of objects with column, op, and value.');
    }
  }

  private buildMysqlWhereClause(filterStr: string): { clause: string; params: any[] } {
    if (!filterStr || !filterStr.trim()) return { clause: '', params: [] };
    try {
      const filters = JSON.parse(filterStr);
      if (!Array.isArray(filters) || filters.length === 0) return { clause: '', params: [] };
      
      const allowedOps = ['=', '!=', '>', '<', '>=', '<=', 'LIKE'];
      const clauses: string[] = [];
      const params: any[] = [];
      
      for (const f of filters) {
        if (!f.column || typeof f.column !== 'string' || !/^[a-zA-Z0-9_]{1,64}$/.test(f.column)) {
          throw new BadRequestException('Invalid column name in filter.');
        }
        if (!f.op || typeof f.op !== 'string' || !allowedOps.includes(f.op.toUpperCase())) {
          throw new BadRequestException('Invalid operator in filter.');
        }
        params.push(f.value);
        clauses.push(`${this.validateMysqlIdentifier(f.column)} ${f.op.toUpperCase()} ?`);
      }
      
      return { clause: `WHERE ${clauses.join(' AND ')}`, params };
    } catch (e: any) {
      if (e instanceof BadRequestException) throw e;
      throw new BadRequestException('Filter must be a valid JSON array of objects with column, op, and value.');
    }
  }

  async getTables(dbId: string, teamId: string) {
    const db = await this.prisma.databaseInstance.findFirst({
      where: { id: dbId, teamId },
    });
    if (!db) throw new NotFoundException('Database not found.');

    if (db.type === 'POSTGRESQL') {
      const pgClient = this.getPgClient(db);
      try {
        await pgClient.connect();
        const res = await pgClient.query(`
          SELECT table_name 
          FROM information_schema.tables 
          WHERE table_schema = 'public' 
            AND table_type = 'BASE TABLE'
          ORDER BY table_name;
        `);
        return res.rows.map((r: any) => r.table_name);
      } catch (err: any) {
        this.logger.error(`Failed to get PostgreSQL tables for ${db.dbName}: ${err.message}`);
        return [];
      } finally {
        await pgClient.end().catch(() => {});
      }
    }

    if (db.type === 'MYSQL') {
      let conn: any;
      try {
        conn = await this.getMysqlConnection(db);
        const [rows]: any = await conn.query('SHOW TABLES');
        return (rows || []).map((r: any) => Object.values(r)[0]);
      } catch (err: any) {
        this.logger.error(`Failed to get MySQL tables for ${db.dbName}: ${err.message}`);
        return [];
      } finally {
        if (conn) await conn.end().catch(() => {});
      }
    }

    if (db.type === 'REDIS') {
      return ['(All Keys)'];
    }

    if (db.type === 'MONGODB') {
      try {
        const out = await this.execMongosh(db, `print(JSON.stringify(db.getCollectionNames().sort()));`);
        const parsed = JSON.parse(out || '[]');
        return Array.isArray(parsed) ? parsed : [];
      } catch (err: any) {
        this.logger.error(`Failed to get MongoDB collections for ${db.dbName}: ${err.message}`);
        return [];
      }
    }

    return [];
  }

  async runQuery(dbId: string, teamId: string, sql: string) {
    const db = await this.prisma.databaseInstance.findFirst({
      where: { id: dbId, teamId },
    });
    if (!db) throw new NotFoundException('Database not found.');

    if (db.type === 'POSTGRESQL') {
      const pgClient = this.getPgClient(db);
      try {
        await pgClient.connect();
        const result = await pgClient.query(sql);

        if (Array.isArray(result)) {
          const last = result[result.length - 1];
          return {
            success: true,
            rows: last?.rows || [],
            columns: last?.fields ? last.fields.map((f: any) => f.name) : (last?.rows?.length > 0 ? Object.keys(last.rows[0]) : []),
            message: `Executed ${result.length} statement(s).`,
          };
        }

        const isSelect = result.command === 'SELECT';
        return {
          success: true,
          rows: result.rows || [],
          columns: result.fields ? result.fields.map((f: any) => f.name) : (result.rows?.length > 0 ? Object.keys(result.rows[0]) : []),
          affectedRows: result.rowCount || 0,
          message: isSelect
            ? `Query returned ${result.rows?.length || 0} row(s).`
            : `Query executed successfully (${result.command} ${result.rowCount || 0}).`,
        };
      } catch (err: any) {
        throw new BadRequestException(err.message);
      } finally {
        await pgClient.end().catch(() => {});
      }
    }

    if (db.type === 'MYSQL') {
      let conn: any;
      try {
        conn = await this.getMysqlConnection(db);
        const [result, fields]: any = await conn.query(sql);
        if (Array.isArray(result)) {
          return {
            success: true,
            rows: result,
            columns: fields ? fields.map((f: any) => f.name) : (result.length > 0 ? Object.keys(result[0]) : []),
            message: `Query returned ${result.length} row(s).`,
          };
        } else {
          return {
            success: true,
            affectedRows: result?.affectedRows || 0,
            lastInsertRowid: result?.insertId ? String(result.insertId) : undefined,
            message: `Query executed successfully (${result?.affectedRows || 0} row(s) affected).`,
          };
        }
      } catch (err: any) {
        throw new BadRequestException(err.message);
      } finally {
        if (conn) await conn.end().catch(() => {});
      }
    }

    if (db.type === 'REDIS') {
      const redis = this.getRedisClient(db);
      try {
        const parts = sql.trim().match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) || [];
        const cleanParts = parts.map(p => p.replace(/^["']|["']$/g, ''));
        if (cleanParts.length === 0) throw new BadRequestException('Empty command.');
        const cmd = cleanParts[0].toLowerCase();
        const args = cleanParts.slice(1);
        const result = await (redis as any).call(cmd, ...args);
        let rows: any[] = [];
        let columns: string[] = ['result'];
        if (Array.isArray(result)) {
          rows = result.map((item, idx) => ({ index: idx + 1, item: typeof item === 'object' ? JSON.stringify(item) : String(item) }));
          columns = ['index', 'item'];
        } else if (typeof result === 'object' && result !== null) {
          rows = [result];
          columns = Object.keys(result);
        } else {
          rows = [{ command: sql.trim(), result: String(result) }];
          columns = ['command', 'result'];
        }
        return {
          success: true,
          rows,
          columns,
          message: `Command "${cmd.toUpperCase()}" executed successfully.`,
        };
      } catch (err: any) {
        throw new BadRequestException(err.message);
      } finally {
        redis.disconnect();
      }
    }

    if (db.type === 'MONGODB') {
      const expr = sql.trim().replace(/;+\s*$/, '');
      if (!expr) throw new BadRequestException('Empty MongoDB command.');
      try {
        const script = `
const __normalize = (v) => {
  if (v === null || v === undefined) return v;
  if (typeof v === 'object' && typeof v.toHexString === 'function') return v.toHexString();
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.map(__normalize);
  if (typeof v === 'object') {
    const out = {};
    for (const k of Object.keys(v)) {
      const val = v[k];
      out[k] = (val && typeof val === 'object' && !(val instanceof Date) && typeof val.toHexString !== 'function')
        ? JSON.stringify(__normalize(val))
        : __normalize(val);
    }
    return out;
  }
  return v;
};
let __res = (${expr});
if (__res && typeof __res.toArray === 'function') __res = __res.toArray();
if (Array.isArray(__res)) {
  const rows = __res.map((item) => (typeof item === 'object' && item !== null ? __normalize(item) : { value: item }));
  print(JSON.stringify({ kind: 'array', rows }));
} else if (typeof __res === 'object' && __res !== null) {
  print(JSON.stringify({ kind: 'object', rows: [__normalize(__res)] }));
} else {
  print(JSON.stringify({ kind: 'scalar', rows: [{ result: __res === undefined ? 'OK' : String(__res) }] }));
}
`;
        const out = await this.execMongosh(db, script);
        const parsed = JSON.parse(out || '{"kind":"scalar","rows":[]}');
        const rows: any[] = Array.isArray(parsed.rows) ? parsed.rows : [];
        const colSet = new Set<string>();
        for (const r of rows) {
          if (r && typeof r === 'object') {
            for (const k of Object.keys(r)) colSet.add(k);
          }
        }
        return {
          success: true,
          rows,
          columns: Array.from(colSet),
          message: `MongoDB command returned ${rows.length} record(s).`,
        };
      } catch (err: any) {
        throw new BadRequestException(err.message);
      }
    }

    throw new BadRequestException(`Database type "${db.type}" is not supported.`);
  }

  // ---- TABLE EDITOR METHODS ----

  async getTableSchema(dbId: string, teamId: string, tableName: string) {
    const db = await this.prisma.databaseInstance.findFirst({ where: { id: dbId, teamId } });
    if (!db) throw new NotFoundException('Database not found.');

    if (db.type === 'POSTGRESQL') {
      const safeTable = this.validateIdentifier(tableName, 'table name');
      const rawTable = tableName.replace(/"/g, '');
      const pgClient = this.getPgClient(db);
      try {
        await pgClient.connect();
        const colsRes = await pgClient.query(`
          SELECT 
            column_name as name, 
            data_type as type, 
            is_nullable = 'NO' as notnull, 
            column_default as dflt_value,
            ordinal_position as cid
          FROM information_schema.columns 
          WHERE table_schema = 'public' AND table_name = $1
          ORDER BY ordinal_position;
        `, [rawTable]);

        const pkRes = await pgClient.query(`
          SELECT kcu.column_name
          FROM information_schema.table_constraints tc
          JOIN information_schema.key_column_usage kcu
            ON tc.constraint_name = kcu.constraint_name
            AND tc.table_schema = kcu.table_schema
          WHERE tc.constraint_type = 'PRIMARY KEY'
            AND tc.table_schema = 'public'
            AND tc.table_name = $1
          ORDER BY kcu.ordinal_position;
        `, [rawTable]);

        const pkCols = new Set(pkRes.rows.map((r: any) => r.column_name));
        const primaryKey = pkRes.rows[0]?.column_name || colsRes.rows[0]?.name || 'id';

        return {
          columns: colsRes.rows.map((c: any) => ({
            cid: c.cid,
            name: c.name,
            type: c.type,
            notnull: c.notnull,
            dflt_value: c.dflt_value,
            pk: pkCols.has(c.name),
          })),
          primaryKey,
        };
      } catch (err: any) {
        this.logger.error(`Failed to get PostgreSQL schema for ${rawTable}: ${err.message}`);
        throw new BadRequestException(`Failed to read schema for table "${tableName}": ${err.message}`);
      } finally {
        await pgClient.end().catch(() => {});
      }
    }

    if (db.type === 'MYSQL') {
      let conn: any;
      try {
        conn = await this.getMysqlConnection(db);
        const safeTable = this.validateMysqlIdentifier(tableName, 'table name');
        const [cols]: any = await conn.query(`DESCRIBE ${safeTable}`);
        const columns = (cols || []).map((c: any, idx: number) => ({
          cid: idx,
          name: c.Field,
          type: c.Type,
          notnull: c.Null === 'NO',
          dflt_value: c.Default,
          pk: c.Key === 'PRI',
        }));
        const pk = columns.find((c: any) => c.pk)?.name || columns[0]?.name || 'id';
        return { columns, primaryKey: pk };
      } catch (err: any) {
        this.logger.error(`Failed to get MySQL schema for ${tableName}: ${err.message}`);
        throw new BadRequestException(`Failed to read schema for table "${tableName}": ${err.message}`);
      } finally {
        if (conn) await conn.end().catch(() => {});
      }
    }

    if (db.type === 'REDIS') {
      return {
        columns: [
          { cid: 0, name: 'key', type: 'string', notnull: true, pk: true },
          { cid: 1, name: 'type', type: 'string', notnull: true, pk: false },
          { cid: 2, name: 'ttl', type: 'string', notnull: false, pk: false },
          { cid: 3, name: 'value', type: 'text', notnull: false, pk: false },
        ],
        primaryKey: 'key',
      };
    }

    if (db.type === 'MONGODB') {
      const safeCol = this.validateMongoCollection(tableName);
      try {
        const script = `
const docs = db.getCollection(${JSON.stringify(safeCol)}).find({}).limit(20).toArray();
const fields = new Map();
fields.set('_id', 'ObjectId');
for (const doc of docs) {
  for (const k of Object.keys(doc)) {
    if (!fields.has(k)) {
      const v = doc[k];
      const t = v === null ? 'null' : Array.isArray(v) ? 'array' : (v instanceof Date ? 'date' : typeof v);
      fields.set(k, t);
    }
  }
}
const cols = Array.from(fields.entries()).map(([name, type], idx) => ({
  cid: idx,
  name,
  type,
  notnull: name === '_id',
  pk: name === '_id',
}));
print(JSON.stringify({ columns: cols, primaryKey: '_id' }));
`;
        const out = await this.execMongosh(db, script);
        return JSON.parse(out || '{"columns":[],"primaryKey":"_id"}');
      } catch (err: any) {
        this.logger.error(`Failed to get MongoDB schema for ${safeCol}: ${err.message}`);
        throw new BadRequestException(`Failed to read schema for collection "${tableName}": ${err.message}`);
      }
    }

    return { columns: [], primaryKey: 'id' };
  }

  async getTableRows(dbId: string, teamId: string, tableName: string, page = 1, pageSize = 50, filter = '') {
    const db = await this.prisma.databaseInstance.findFirst({ where: { id: dbId, teamId } });
    if (!db) throw new NotFoundException('Database not found.');

    if (db.type === 'POSTGRESQL') {
      const safeTable = this.validateIdentifier(tableName, 'table name');
      const pgClient = this.getPgClient(db);
      try {
        await pgClient.connect();
        const { clause: whereClause, params: whereParams } = this.buildPgWhereClause(filter);
        
        const countSql = `SELECT COUNT(*) as cnt FROM ${safeTable} ${whereClause}`;
        const countRes = await pgClient.query(countSql, whereParams);
        const total = parseInt(countRes.rows[0]?.cnt || '0', 10);

        const offset = (page - 1) * pageSize;
        const limitParamIndex = whereParams.length + 1;
        const offsetParamIndex = whereParams.length + 2;
        const querySql = `SELECT * FROM ${safeTable} ${whereClause} LIMIT $${limitParamIndex} OFFSET $${offsetParamIndex}`;
        const queryParams = [...whereParams, pageSize, offset];

        const rowsRes = await pgClient.query(querySql, queryParams);
        const rows = rowsRes.rows;
        const columns = rowsRes.fields ? rowsRes.fields.map((f: any) => f.name) : (rows.length > 0 ? Object.keys(rows[0]) : []);

        return {
          rows,
          columns,
          total,
          page,
          pageSize,
        };
      } catch (err: any) {
        this.logger.error(`Failed to get PostgreSQL rows for ${safeTable}: ${err.message}`);
        throw new BadRequestException(`Failed to fetch rows for table "${tableName}": ${err.message}`);
      } finally {
        await pgClient.end().catch(() => {});
      }
    }

    if (db.type === 'MYSQL') {
      let conn: any;
      try {
        conn = await this.getMysqlConnection(db);
        const safeTable = this.validateMysqlIdentifier(tableName, 'table name');
        const { clause: whereClause, params: whereParams } = this.buildMysqlWhereClause(filter);
        const [countRes]: any = await conn.query(`SELECT COUNT(*) as cnt FROM ${safeTable} ${whereClause}`, whereParams);
        const total = countRes[0]?.cnt ? parseInt(countRes[0].cnt, 10) : 0;

        const offset = (page - 1) * pageSize;
        const [rows]: any = await conn.query(`SELECT * FROM ${safeTable} ${whereClause} LIMIT ? OFFSET ?`, [...whereParams, pageSize, offset]);
        const columns = rows.length > 0 ? Object.keys(rows[0]) : [];

        return {
          rows,
          columns,
          total,
          page,
          pageSize,
        };
      } catch (err: any) {
        this.logger.error(`Failed to get MySQL rows for ${tableName}: ${err.message}`);
        throw new BadRequestException(`Failed to fetch rows for table "${tableName}": ${err.message}`);
      } finally {
        if (conn) await conn.end().catch(() => {});
      }
    }

    if (db.type === 'REDIS') {
      const redis = this.getRedisClient(db);
      try {
        const matchPattern = filter?.trim() ? `*${filter.trim()}*` : '*';
        const keys = await redis.keys(matchPattern);
        keys.sort();
        const total = keys.length;
        const offset = (page - 1) * pageSize;
        const pageKeys = keys.slice(offset, offset + pageSize);
        const rows = [];
        for (const k of pageKeys) {
          const type = await redis.type(k);
          const ttl = await redis.ttl(k);
          let val = '';
          try {
            if (type === 'string') val = (await redis.get(k)) || '';
            else if (type === 'hash') val = JSON.stringify(await redis.hgetall(k));
            else if (type === 'list') val = JSON.stringify(await redis.lrange(k, 0, 10));
            else if (type === 'set') val = JSON.stringify(await redis.smembers(k));
            else val = `[${type}]`;
          } catch {
            val = `[${type}]`;
          }
          rows.push({
            key: k,
            type,
            ttl: ttl >= 0 ? `${ttl}s` : (ttl === -1 ? 'None' : 'Expired'),
            value: val,
          });
        }
        return {
          rows,
          columns: ['key', 'type', 'ttl', 'value'],
          total,
          page,
          pageSize,
        };
      } catch (err: any) {
        this.logger.error(`Failed to get Redis keys for ${db.name}: ${err.message}`);
        throw new BadRequestException(`Failed to fetch Redis keys: ${err.message}`);
      } finally {
        redis.disconnect();
      }
    }

    if (db.type === 'MONGODB') {
      const safeCol = this.validateMongoCollection(tableName);
      try {
        const offset = (page - 1) * pageSize;
        const filterTrim = (filter || '').trim();
        const script = `
const coll = db.getCollection(${JSON.stringify(safeCol)});
let query = {};
const rawFilter = ${JSON.stringify(filterTrim)};
if (rawFilter) {
  try {
    const parsed = JSON.parse(rawFilter);
    if (Array.isArray(parsed) && parsed.length > 0) {
      query = {};
      for (const f of parsed) {
        if (f && f.column) query[f.column] = f.value;
      }
    } else if (parsed && typeof parsed === 'object') {
      query = parsed;
    }
  } catch {
    query = {};
  }
}
const total = coll.countDocuments(query);
const docs = coll.find(query).skip(${offset}).limit(${pageSize}).toArray();
const colSet = new Set(['_id']);
const rows = docs.map((doc) => {
  const row = {};
  for (const k of Object.keys(doc)) {
    colSet.add(k);
    const v = doc[k];
    if (v && typeof v === 'object' && typeof v.toHexString === 'function') row[k] = v.toHexString();
    else if (v instanceof Date) row[k] = v.toISOString();
    else if (v && typeof v === 'object') row[k] = JSON.stringify(v);
    else row[k] = v;
  }
  return row;
});
print(JSON.stringify({ rows, columns: Array.from(colSet), total }));
`;
        const out = await this.execMongosh(db, script);
        const parsed = JSON.parse(out || '{"rows":[],"columns":["_id"],"total":0}');
        return {
          rows: parsed.rows || [],
          columns: parsed.columns || ['_id'],
          total: parsed.total || 0,
          page,
          pageSize,
        };
      } catch (err: any) {
        this.logger.error(`Failed to get MongoDB documents for ${safeCol}: ${err.message}`);
        throw new BadRequestException(`Failed to fetch documents for collection "${tableName}": ${err.message}`);
      }
    }

    return { rows: [], columns: [], total: 0, page, pageSize };
  }

  async insertRow(dbId: string, teamId: string, tableName: string, data: Record<string, any>) {
    const db = await this.prisma.databaseInstance.findFirst({ where: { id: dbId, teamId } });
    if (!db) throw new NotFoundException('Database not found.');

    if (db.type === 'POSTGRESQL') {
      const safeTable = this.validateIdentifier(tableName, 'table name');
      const pgClient = this.getPgClient(db);
      try {
        await pgClient.connect();
        const keys = Object.keys(data).filter(k => data[k] !== undefined && data[k] !== '');
        if (keys.length === 0) throw new BadRequestException('No data provided for insert.');
        const safeCols = keys.map(k => this.validateIdentifier(k, 'column name')).join(', ');
        const placeholders = keys.map((_, i) => `$${i + 1}`).join(', ');
        const values = keys.map(k => data[k]);
        const res = await pgClient.query(
          `INSERT INTO ${safeTable} (${safeCols}) VALUES (${placeholders}) RETURNING *`,
          values
        );
        return { success: true, lastInsertRowid: res.rows[0]?.id?.toString() || '1' };
      } catch (err: any) {
        throw new BadRequestException(err.message);
      } finally {
        await pgClient.end().catch(() => {});
      }
    }

    if (db.type === 'MYSQL') {
      let conn: any;
      try {
        conn = await this.getMysqlConnection(db);
        const safeTable = this.validateMysqlIdentifier(tableName, 'table name');
        const keys = Object.keys(data).filter(k => data[k] !== undefined && data[k] !== '');
        if (keys.length === 0) throw new BadRequestException('No data provided for insert.');
        const safeCols = keys.map(k => this.validateMysqlIdentifier(k, 'column name')).join(', ');
        const placeholders = keys.map(() => '?').join(', ');
        const values = keys.map(k => data[k]);
        const [res]: any = await conn.query(`INSERT INTO ${safeTable} (${safeCols}) VALUES (${placeholders})`, values);
        return { success: true, lastInsertRowid: res.insertId?.toString() || '1' };
      } catch (err: any) {
        throw new BadRequestException(err.message);
      } finally {
        if (conn) await conn.end().catch(() => {});
      }
    }

    if (db.type === 'REDIS') {
      const redis = this.getRedisClient(db);
      try {
        const key = data.key || data.Key;
        if (!key) throw new BadRequestException('A key name is required to insert into Redis.');
        const val = data.value !== undefined ? String(data.value) : '';
        await redis.set(key, val);
        return { success: true, lastInsertRowid: key };
      } catch (err: any) {
        throw new BadRequestException(err.message);
      } finally {
        redis.disconnect();
      }
    }

    if (db.type === 'MONGODB') {
      const safeCol = this.validateMongoCollection(tableName);
      const doc: Record<string, any> = {};
      for (const [k, v] of Object.entries(data)) {
        if (k === '_id' && (v === undefined || v === '')) continue;
        if (v !== undefined && v !== '') doc[k] = this.parseMongoFieldValue(v);
      }
      if (Object.keys(doc).length === 0) throw new BadRequestException('No data provided for insert.');
      try {
        const script = `
const res = db.getCollection(${JSON.stringify(safeCol)}).insertOne(${JSON.stringify(doc)});
print(JSON.stringify({ id: res.insertedId && typeof res.insertedId.toHexString === 'function' ? res.insertedId.toHexString() : String(res.insertedId || '1') }));
`;
        const out = await this.execMongosh(db, script);
        const parsed = JSON.parse(out || '{"id":"1"}');
        return { success: true, lastInsertRowid: parsed.id };
      } catch (err: any) {
        throw new BadRequestException(err.message);
      }
    }

    throw new BadRequestException(`Database type "${db.type}" is not supported.`);
  }

  async updateRow(dbId: string, teamId: string, tableName: string, primaryKey: string, pkValue: any, data: Record<string, any>) {
    const db = await this.prisma.databaseInstance.findFirst({ where: { id: dbId, teamId } });
    if (!db) throw new NotFoundException('Database not found.');

    if (db.type === 'POSTGRESQL') {
      const safeTable = this.validateIdentifier(tableName, 'table name');
      const safePk = this.validateIdentifier(primaryKey, 'primary key');
      const pgClient = this.getPgClient(db);
      try {
        await pgClient.connect();
        const keys = Object.keys(data).filter(k => k !== primaryKey);
        if (keys.length === 0) throw new BadRequestException('No fields to update.');
        const setClauses = keys.map((k, i) => `${this.validateIdentifier(k, 'column name')} = $${i + 1}`).join(', ');
        const values = [...keys.map(k => data[k]), pkValue];
        const res = await pgClient.query(
          `UPDATE ${safeTable} SET ${setClauses} WHERE ${safePk} = $${values.length}`,
          values
        );
        return { success: true, affectedRows: res.rowCount || 0 };
      } catch (err: any) {
        throw new BadRequestException(err.message);
      } finally {
        await pgClient.end().catch(() => {});
      }
    }

    if (db.type === 'MYSQL') {
      let conn: any;
      try {
        conn = await this.getMysqlConnection(db);
        const safeTable = this.validateMysqlIdentifier(tableName, 'table name');
        const safePk = this.validateMysqlIdentifier(primaryKey, 'primary key');
        const keys = Object.keys(data).filter(k => k !== primaryKey);
        if (keys.length === 0) throw new BadRequestException('No fields to update.');
        const setClauses = keys.map(k => `${this.validateMysqlIdentifier(k, 'column name')} = ?`).join(', ');
        const values = [...keys.map(k => data[k]), pkValue];
        const [res]: any = await conn.query(`UPDATE ${safeTable} SET ${setClauses} WHERE ${safePk} = ?`, values);
        return { success: true, affectedRows: res.affectedRows || 0 };
      } catch (err: any) {
        throw new BadRequestException(err.message);
      } finally {
        if (conn) await conn.end().catch(() => {});
      }
    }

    if (db.type === 'REDIS') {
      const redis = this.getRedisClient(db);
      try {
        const val = data.value !== undefined ? String(data.value) : '';
        await redis.set(pkValue, val);
        return { success: true, affectedRows: 1 };
      } catch (err: any) {
        throw new BadRequestException(err.message);
      } finally {
        redis.disconnect();
      }
    }

    if (db.type === 'MONGODB') {
      const safeCol = this.validateMongoCollection(tableName);
      const updates: Record<string, any> = {};
      for (const [k, v] of Object.entries(data)) {
        if (k === '_id' || k === primaryKey) continue;
        updates[k] = this.parseMongoFieldValue(v);
      }
      if (Object.keys(updates).length === 0) throw new BadRequestException('No fields to update.');
      try {
        const rawPk = String(pkValue);
        const script = `
const pk = /^[a-fA-F0-9]{24}$/.test(${JSON.stringify(rawPk)}) ? ObjectId.createFromHexString(${JSON.stringify(rawPk)}) : ${JSON.stringify(pkValue)};
const res = db.getCollection(${JSON.stringify(safeCol)}).updateOne({ _id: pk }, { $set: ${JSON.stringify(updates)} });
print(JSON.stringify({ modifiedCount: res.modifiedCount || res.matchedCount || 0 }));
`;
        const out = await this.execMongosh(db, script);
        const parsed = JSON.parse(out || '{"modifiedCount":0}');
        return { success: true, affectedRows: parsed.modifiedCount || 0 };
      } catch (err: any) {
        throw new BadRequestException(err.message);
      }
    }

    throw new BadRequestException(`Database type "${db.type}" is not supported.`);
  }

  async deleteRow(dbId: string, teamId: string, tableName: string, primaryKey: string, pkValue: any) {
    const db = await this.prisma.databaseInstance.findFirst({ where: { id: dbId, teamId } });
    if (!db) throw new NotFoundException('Database not found.');

    if (db.type === 'POSTGRESQL') {
      const safeTable = this.validateIdentifier(tableName, 'table name');
      const safePk = this.validateIdentifier(primaryKey, 'primary key');
      const pgClient = this.getPgClient(db);
      try {
        await pgClient.connect();
        const res = await pgClient.query(
          `DELETE FROM ${safeTable} WHERE ${safePk} = $1`,
          [pkValue]
        );
        return { success: true, affectedRows: res.rowCount || 0 };
      } catch (err: any) {
        throw new BadRequestException(err.message);
      } finally {
        await pgClient.end().catch(() => {});
      }
    }

    if (db.type === 'MYSQL') {
      let conn: any;
      try {
        conn = await this.getMysqlConnection(db);
        const safeTable = this.validateMysqlIdentifier(tableName, 'table name');
        const safePk = this.validateMysqlIdentifier(primaryKey, 'primary key');
        const [res]: any = await conn.query(`DELETE FROM ${safeTable} WHERE ${safePk} = ?`, [pkValue]);
        return { success: true, affectedRows: res.affectedRows || 0 };
      } catch (err: any) {
        throw new BadRequestException(err.message);
      } finally {
        if (conn) await conn.end().catch(() => {});
      }
    }

    if (db.type === 'REDIS') {
      const redis = this.getRedisClient(db);
      try {
        const res = await redis.del(pkValue);
        return { success: true, affectedRows: res };
      } catch (err: any) {
        throw new BadRequestException(err.message);
      } finally {
        redis.disconnect();
      }
    }

    if (db.type === 'MONGODB') {
      const safeCol = this.validateMongoCollection(tableName);
      try {
        const rawPk = String(pkValue);
        const script = `
const pk = /^[a-fA-F0-9]{24}$/.test(${JSON.stringify(rawPk)}) ? ObjectId.createFromHexString(${JSON.stringify(rawPk)}) : ${JSON.stringify(pkValue)};
const res = db.getCollection(${JSON.stringify(safeCol)}).deleteOne({ _id: pk });
print(JSON.stringify({ deletedCount: res.deletedCount || 0 }));
`;
        const out = await this.execMongosh(db, script);
        const parsed = JSON.parse(out || '{"deletedCount":0}');
        return { success: true, affectedRows: parsed.deletedCount || 0 };
      } catch (err: any) {
        throw new BadRequestException(err.message);
      }
    }

    throw new BadRequestException(`Database type "${db.type}" is not supported.`);
  }

  async getDatabaseNetworkRules(dbId: string, teamId: string, clientIp?: string) {
    const db = await this.prisma.databaseInstance.findFirst({ where: { id: dbId, teamId } });
    if (!db) throw new NotFoundException('Database not found.');

    let rules: Array<{ ip: string; description: string; addedAt?: string }> = [];
    if (db.allowedIps) {
      try {
        rules = JSON.parse(db.allowedIps);
      } catch {
        rules = db.allowedIps.split(',').map((ip: string) => ({
          ip: ip.trim(),
          description: ip.trim() === '0.0.0.0/0' ? 'Allow All Traffic' : 'Allowed IP',
          addedAt: db.createdAt.toISOString(),
        })).filter(r => r.ip);
      }
    }

    if (!rules || rules.length === 0) {
      rules = [
        {
          ip: '0.0.0.0/0',
          description: 'Allow All Traffic (Default)',
          addedAt: db.createdAt.toISOString(),
        },
      ];
    }

    const isAllowAll = rules.some(r => r.ip === '0.0.0.0/0' || r.ip === '::/0');

    return {
      databaseId: db.id,
      databaseName: db.name,
      databaseType: db.type,
      port: db.port,
      host: db.host,
      isAllowAll,
      rules,
      clientIp: clientIp || '127.0.0.1',
    };
  }

  async updateDatabaseNetworkRules(
    dbId: string,
    teamId: string,
    rules: Array<{ ip: string; description?: string }>,
  ) {
    const db = await this.prisma.databaseInstance.findFirst({ where: { id: dbId, teamId } });
    if (!db) throw new NotFoundException('Database not found.');

    if (!Array.isArray(rules)) {
      throw new BadRequestException('Rules must be an array of IP specifications.');
    }

    const cleanRules = rules.map(r => {
      const ip = (r.ip || '').trim();
      if (!ip) throw new BadRequestException('IP address or CIDR cannot be empty.');
      const ipPattern = /^([0-9a-fA-F:.]+(\/[0-9]{1,3})?)$/;
      if (!ipPattern.test(ip)) {
        throw new BadRequestException(`Invalid IP or CIDR address format: ${ip}`);
      }
      return {
        ip,
        description: (r.description || '').trim() || (ip === '0.0.0.0/0' ? 'Allow All Traffic' : 'Allowed IP'),
        addedAt: new Date().toISOString(),
      };
    });

    const serialized = JSON.stringify(cleanRules);

    await this.prisma.databaseInstance.update({
      where: { id: dbId, teamId },
      data: { allowedIps: serialized },
    });

    await this.prisma.auditLog.create({
      data: {
        teamId,
        action: 'DATABASE.UPDATE_NETWORK_RULES',
        targetType: 'DATABASE',
        targetId: dbId,
        details: JSON.stringify({
          databaseName: db.name,
          ruleCount: cleanRules.length,
          rules: cleanRules.map(r => r.ip),
        }),
      },
    });

    sendDiscordNotification(teamId, 'database', {
      title: `🛡️ Database Firewall Updated: ${db.name}`,
      description: `Updated network access rules for **${db.name}** (${cleanRules.length} allowed rule${cleanRules.length === 1 ? '' : 's'}).`,
      color: 3899904,
      fields: [
        { name: 'Rules', value: cleanRules.map(r => `\`${r.ip}\``).slice(0, 5).join(', ') || 'None', inline: false }
      ]
    });

    return {
      success: true,
      rules: cleanRules,
      isAllowAll: cleanRules.some(r => r.ip === '0.0.0.0/0' || r.ip === '::/0'),
    };
  }

  async provisionPostgresDatabase(username?: string | null, password?: string | null, dbName?: string | null): Promise<boolean> {
    if (!username || !password || !dbName) return false;
    try {
      const { exec } = require('child_process');
      const util = require('util');
      const execAsync = util.promisify(exec);

      const safeUser = username.replace(/[^a-zA-Z0-9_]/g, '');
      const safeDb = dbName.replace(/[^a-zA-Z0-9_]/g, '');
      const safePass = password.replace(/'/g, "''");

      const isSuperUser = safeUser.toLowerCase() === (process.env.POSTGRES_USER || 'khclouduser').toLowerCase() || safeUser.toLowerCase() === 'postgres';
      const roleScript = isSuperUser
        ? `-- Superuser "${safeUser}" is managed by platform environment; preserve credentials`
        : `
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${safeUser}') THEN
    CREATE ROLE "${safeUser}" WITH LOGIN PASSWORD '${safePass}' CREATEDB;
  ELSE
    ALTER ROLE "${safeUser}" WITH LOGIN PASSWORD '${safePass}' CREATEDB;
  END IF;
END
$$;`;

      const sqlScript = `
${roleScript}

SELECT 'CREATE DATABASE "${safeDb}" OWNER "${safeUser}"'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '${safeDb}')\\gexec

GRANT ALL PRIVILEGES ON DATABASE "${safeDb}" TO "${safeUser}";
ALTER DATABASE "${safeDb}" OWNER TO "${safeUser}";

\\c "${safeDb}"
GRANT ALL ON SCHEMA public TO "${safeUser}";
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO "${safeUser}";
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO "${safeUser}";
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO "${safeUser}";
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO "${safeUser}";
`;

      const base64Sql = Buffer.from(sqlScript).toString('base64');

      const shellScript = `
echo '${base64Sql}' | base64 -d > /tmp/provision_${safeUser}.sql
PUSER="\${POSTGRES_USER:-khclouduser}"
PPASS="\${POSTGRES_PASSWORD:-khcloudpassword}"
PDB="\${POSTGRES_DB:-postgres}"
export PGPASSWORD="$PPASS"

psql -U "$PUSER" -d "$PDB" -f /tmp/provision_${safeUser}.sql 2>/dev/null || \\
psql -U postgres -d postgres -f /tmp/provision_${safeUser}.sql 2>/dev/null || \\
psql -U khclouduser -d khclouddb -f /tmp/provision_${safeUser}.sql 2>/dev/null || \\
psql -U "$PUSER" -d postgres -f /tmp/provision_${safeUser}.sql

rm -f /tmp/provision_${safeUser}.sql
`;

      const base64Shell = Buffer.from(shellScript).toString('base64');
      const cmd = `docker exec -i kh-cloud-postgres sh -c "echo '${base64Shell}' | base64 -d | sh"`;

      await execAsync(cmd, { timeout: 15000 });
      this.logger.log(`Provisioned PostgreSQL user "${safeUser}" and database "${safeDb}" in kh-cloud-postgres`);
      return true;
    } catch (e: any) {
      this.logger.warn(`Postgres provision note for ${username}: ${e.message}`);
      return false;
    }
  }

  async provisionMysqlDatabase(username?: string | null, password?: string | null, dbName?: string | null): Promise<boolean> {
    if (!username || !password || !dbName) return false;
    try {
      const { exec } = require('child_process');
      const util = require('util');
      const execAsync = util.promisify(exec);

      const safeUser = username.replace(/[^a-zA-Z0-9_]/g, '');
      const safeDb = dbName.replace(/[^a-zA-Z0-9_]/g, '');
      const safePass = password.replace(/'/g, "''");

      if (safeUser === 'root') return true;

      const sql = `
CREATE DATABASE IF NOT EXISTS \\\`${safeDb}\\\`;
CREATE USER IF NOT EXISTS '${safeUser}'@'%' IDENTIFIED WITH mysql_native_password BY '${safePass}';
ALTER USER '${safeUser}'@'%' IDENTIFIED WITH mysql_native_password BY '${safePass}';
GRANT ALL PRIVILEGES ON \\\`${safeDb}\\\`.* TO '${safeUser}'@'%';
FLUSH PRIVILEGES;
`;
      const rootPass = process.env.MYSQL_ROOT_PASSWORD || 'khcloudrootpassword';
      const oneLine = sql.replace(/\n/g, ' ').replace(/"/g, '\\"');
      const cmd = `docker exec -i kh-cloud-mysql mysql -uroot -p"${rootPass}" -e "${oneLine}"`;

      await execAsync(cmd, { timeout: 15000 });
      this.logger.log(`Provisioned MySQL user "${safeUser}" and database "${safeDb}" in kh-cloud-mysql`);
      return true;
    } catch (e: any) {
      this.logger.warn(`MySQL provision note for ${username}: ${e.message}`);
      return false;
    }
  }

  /**
   * Provisions or updates a Redis ACL user with a single password replacing any previous passwords.
   */
  async provisionRedisDatabase(username?: string | null, password?: string | null): Promise<boolean> {
    if (!password) return false;
    try {
      const { exec } = require('child_process');
      const util = require('util');
      const execAsync = util.promisify(exec);

      const safeUser = (username || 'default').replace(/[^a-zA-Z0-9_]/g, '');
      const safePass = password.replace(/["\\]/g, '');

      // In Redis 7, keep the default user unconstrained for internal platform services (DDoS guard, queues)
      if (safeUser === 'default') {
        return true;
      }

      // Replace any prior user passwords before setting the new password while preserving other ACL settings
      const cmd = `docker exec -i kh-cloud-redis redis-cli ACL SETUSER ${safeUser} resetpass on ">${safePass}" "~*" "+@all"`;
      await execAsync(cmd, { timeout: 10000 });
      this.logger.log(`Provisioned Redis ACL user "${safeUser}" in kh-cloud-redis`);
      return true;
    } catch (e: any) {
      this.logger.warn(`Redis provision note for ${username}: ${e.message}`);
      return false;
    }
  }

  private validateMongoCollection(name: string): string {
    const trimmed = (name || '').trim();
    if (!trimmed || trimmed.length > 120 || trimmed.startsWith('$') || trimmed.startsWith('system.') || !/^[a-zA-Z0-9_.-]+$/.test(trimmed)) {
      throw new BadRequestException(`Invalid MongoDB collection name "${name}".`);
    }
    return trimmed;
  }

  private parseMongoFieldValue(val: any): any {
    if (typeof val !== 'string') return val;
    const trimmed = val.trim();
    if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
      try {
        return JSON.parse(trimmed);
      } catch {
        return val;
      }
    }
    return val;
  }

  private async execMongosh(
    db: { dbName?: string | null; username?: string | null; password?: string | null },
    scriptBody: string,
  ): Promise<string> {
    const { exec } = require('child_process');
    const util = require('util');
    const execAsync = util.promisify(exec);

    const safeDb = (db.dbName || 'admin').replace(/[^a-zA-Z0-9_]/g, '');
    const safeUser = (db.username || process.env.MONGO_USER || 'khclouduser').replace(/[^a-zA-Z0-9_]/g, '');
    const safePass = (db.password || process.env.MONGO_PASSWORD || 'khcloudpassword').replace(/["'\\]/g, '');
    const authDb = db.username ? safeDb : 'admin';

    const fullScript = `const db = db.getSiblingDB(${JSON.stringify(safeDb)});\n${scriptBody}`;
    const b64 = Buffer.from(fullScript).toString('base64');
    const tmpFile = `/tmp/kh_mongo_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.js`;
    const cmd = `docker exec kh-cloud-mongodb sh -c "trap 'rm -f ${tmpFile}' EXIT; echo '${b64}' | base64 -d > ${tmpFile} && mongosh --quiet --username '${safeUser}' --password '${safePass}' --authenticationDatabase '${authDb}' --file ${tmpFile}"`;
    const { stdout } = await execAsync(cmd, { timeout: 15000 });
    const lines = (stdout || '').trim().split(/\r?\n/).map((l: string) => l.trim()).filter(Boolean);
    return lines.length > 0 ? lines[lines.length - 1] : '';
  }

  /**
   * Provisions or updates an isolated MongoDB user with readWrite role on its dedicated database.
   */
  async provisionMongoDatabase(username?: string | null, password?: string | null, dbName?: string | null): Promise<boolean> {
    if (!username || !password || !dbName) return false;
    try {
      const { exec } = require('child_process');
      const util = require('util');
      const execAsync = util.promisify(exec);

      const safeUser = username.replace(/[^a-zA-Z0-9_]/g, '');
      const safeDb = dbName.replace(/[^a-zA-Z0-9_]/g, '');
      const safePass = password.replace(/["'\\]/g, '');

      const rootUser = (process.env.MONGO_USER || 'khclouduser').replace(/[^a-zA-Z0-9_]/g, '');
      const rootPass = (process.env.MONGO_PASSWORD || 'khcloudpassword').replace(/["'\\]/g, '');

      const jsScript = `
const targetDb = db.getSiblingDB(${JSON.stringify(safeDb)});
const existing = targetDb.getUser(${JSON.stringify(safeUser)});
if (existing) {
  targetDb.updateUser(${JSON.stringify(safeUser)}, { pwd: ${JSON.stringify(safePass)}, roles: [{ role: "readWrite", db: ${JSON.stringify(safeDb)} }] });
} else {
  targetDb.createUser({ user: ${JSON.stringify(safeUser)}, pwd: ${JSON.stringify(safePass)}, roles: [{ role: "readWrite", db: ${JSON.stringify(safeDb)} }] });
}
`;
      const b64 = Buffer.from(jsScript).toString('base64');
      const cmd = `docker exec -i kh-cloud-mongodb sh -c "echo '${b64}' | base64 -d | mongosh --quiet --username '${rootUser}' --password '${rootPass}' --authenticationDatabase admin"`;
      await execAsync(cmd, { timeout: 15000 });
      this.logger.log(`Provisioned MongoDB user "${safeUser}" on database "${safeDb}" in kh-cloud-mongodb`);
      return true;
    } catch (e: any) {
      this.logger.warn(`MongoDB provision note for ${username}: ${e.message}`);
      return false;
    }
  }
}
