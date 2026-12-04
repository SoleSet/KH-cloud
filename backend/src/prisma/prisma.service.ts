import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    const dbUrl = process.env.DATABASE_URL || 'file:prisma/dev.db';
    const adapter = new PrismaBetterSqlite3({
      url: dbUrl,
    });
    super({ adapter });
  }

  async onModuleInit() {
    await this.$connect();
    await this.ensureSchemaSync();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  private async ensureSchemaSync() {
    try {
      const columns = (await this.$queryRawUnsafe(`PRAGMA table_info("GithubInstallation");`).catch(() => [])) as any[];

      // 1. Ensure avatarUrl column exists in GithubInstallation table
      const hasAvatarUrl = Array.isArray(columns) && columns.some((c: any) => c.name === 'avatarUrl');
      if (!hasAvatarUrl) {
        this.logger.log('Auto-migrating SQLite: Adding avatarUrl column to GithubInstallation');
        await this.$executeRawUnsafe(`ALTER TABLE "GithubInstallation" ADD COLUMN "avatarUrl" TEXT;`).catch((e: any) =>
          this.logger.warn(`Could not add avatarUrl column: ${e.message}`),
        );
      }

      // 2. Ensure userId column exists in GithubInstallation table for strict user-level isolation
      const hasUserId = Array.isArray(columns) && columns.some((c: any) => c.name === 'userId');
      if (!hasUserId) {
        this.logger.log('Auto-migrating SQLite: Adding userId column to GithubInstallation');
        await this.$executeRawUnsafe(`ALTER TABLE "GithubInstallation" ADD COLUMN "userId" TEXT;`).catch((e: any) =>
          this.logger.warn(`Could not add userId column: ${e.message}`),
        );
      }

      // 3. Backfill userId for existing installations: match by githubUsername or team owner
      await this.$executeRawUnsafe(`
        UPDATE "GithubInstallation"
        SET "userId" = (
          SELECT id FROM "user" WHERE LOWER("githubUsername") = LOWER("GithubInstallation"."accountLogin") LIMIT 1
        )
        WHERE "userId" IS NULL;
      `).catch(() => null);

      await this.$executeRawUnsafe(`
        UPDATE "GithubInstallation"
        SET "userId" = (
          SELECT "userId" FROM "TeamMember" WHERE "teamId" = "GithubInstallation"."teamId" AND "role" = 'OWNER' LIMIT 1
        )
        WHERE "userId" IS NULL;
      `).catch(() => null);

      // Clean up any unlinked installations that have no userId
      await this.$executeRawUnsafe(`DELETE FROM "GithubInstallation" WHERE "userId" IS NULL;`).catch(() => null);

      // 4. Drop legacy indexes
      await this.$executeRawUnsafe(`DROP INDEX IF EXISTS "GithubInstallation_teamId_key";`).catch(() => null);
      await this.$executeRawUnsafe(`DROP INDEX IF EXISTS "GithubInstallation_teamId_installationId_key";`).catch(() => null);

      // 5. Ensure composite unique index exists for (userId, installationId)
      await this.$executeRawUnsafe(
        `CREATE UNIQUE INDEX IF NOT EXISTS "GithubInstallation_userId_installationId_key" ON "GithubInstallation"("userId", "installationId");`,
      ).catch(() => null);

      this.logger.log('Database schema self-healing check complete.');
    } catch (err: any) {
      this.logger.warn(`Schema self-healing error: ${err.message}`);
    }
  }

  /**
   * Remove GithubInstallation rows where the same installationId appears
   * under more than one teamId (cross-tenant leakage from old global-sync bug).
   */
  async purgeOrphanedInstallations(): Promise<number> {
    try {
      // Find all installationIds that exist under more than 1 distinct team
      const duplicates = (await this.$queryRawUnsafe(`
        SELECT "installationId"
        FROM "GithubInstallation"
        GROUP BY "installationId"
        HAVING COUNT(DISTINCT "teamId") > 1
      `)) as { installationId: string }[];

      if (!Array.isArray(duplicates) || duplicates.length === 0) {
        this.logger.log('GithubInstallation tenant isolation check: no cross-tenant leakage found.');
        return 0;
      }

      const leakedIds = duplicates.map((d) => d.installationId);
      this.logger.warn(
        `SECURITY: Found ${leakedIds.length} GitHub installationId(s) shared across multiple teams. ` +
          `Purging ALL copies — affected users must reconnect via the GitHub App install flow. ` +
          `Affected installationIds: ${leakedIds.join(', ')}`,
      );

      // Delete ALL rows with these leaked installation IDs (from all teams)
      const deleted = await this.githubInstallation.deleteMany({
        where: { installationId: { in: leakedIds } },
      });

      this.logger.warn(`Purged ${deleted.count} cross-tenant GithubInstallation rows.`);
      return deleted.count;
    } catch (err: any) {
      this.logger.warn(`purgeOrphanedInstallations error: ${err.message}`);
      return 0;
    }
  }
}
