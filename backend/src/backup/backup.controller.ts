import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  Res,
  NotFoundException,
  HttpCode,
  HttpStatus,
  Req,
  ForbiddenException,
} from '@nestjs/common';
import * as express from 'express';
import { BackupService } from './backup.service';
import { TeamBackupService } from './team-backup.service';
import { PrismaService } from '../prisma/prisma.service';
import { Public } from '../auth/public.decorator';

@Controller('api/backups')
export class BackupController {
  constructor(
    private readonly backupService: BackupService,
    private readonly teamBackupService: TeamBackupService,
    private readonly prisma: PrismaService,
  ) {}

  private async enforceAdmin(req: any) {
    if (!req.user?.id) throw new ForbiddenException('Authentication required.');
    const user = await this.prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user || user.role !== 'ADMIN') {
      throw new ForbiddenException('Platform admin access required.');
    }
  }

  private resolveApiBase(req: any): string {
    if (process.env.API_PUBLIC_URL) return process.env.API_PUBLIC_URL.replace(/\/+$/, '');
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'localhost:3001';
    return `${proto}://${host}`;
  }

  private resolveFrontendBase(): string {
    if (process.env.FRONTEND_URL) return process.env.FRONTEND_URL.replace(/\/+$/, '');
    if (process.env.BASE_DOMAIN && process.env.NODE_ENV === 'production') {
      return `https://cloud.${process.env.BASE_DOMAIN}`;
    }
    return 'http://localhost:3000';
  }

  // ── Per-Team External Cloud Backup & Recovery (All Authenticated Users) ──────

  @Get('team/overview')
  async getTeamOverview(@Query('teamId') teamId: string, @Req() req: any) {
    return this.teamBackupService.getTeamBackupOverview(req.user.id, teamId);
  }

  @Get('google-drive/auth-url')
  async getGoogleDriveAuthUrl(@Query('teamId') teamId: string, @Req() req: any) {
    const url = await this.teamBackupService.getGoogleDriveAuthUrl(
      req.user.id,
      teamId,
      this.resolveApiBase(req),
    );
    return { url };
  }

  @Public()
  @Get('google-drive/callback')
  async googleDriveCallback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Req() req: any,
    @Res() res: express.Response,
  ) {
    const frontendBase = this.resolveFrontendBase();
    try {
      await this.teamBackupService.handleGoogleDriveCallback(
        code,
        state,
        this.resolveApiBase(req),
      );
      return res.redirect(`${frontendBase}/?tab=backups&connected=google_drive`);
    } catch (err: any) {
      const msg = encodeURIComponent(err.message || 'Google Drive connection failed');
      return res.redirect(`${frontendBase}/?tab=backups&error=${msg}`);
    }
  }

  @Post('team/destinations/github')
  async connectGithubDestination(
    @Body() body: { teamId: string; repo: string },
    @Req() req: any,
  ) {
    return this.teamBackupService.connectGithubDestination(req.user.id, body.teamId, body.repo);
  }

  @Post('team/destinations/s3')
  async connectS3Destination(
    @Body()
    body: {
      teamId: string;
      endpoint: string;
      bucket: string;
      region?: string;
      accessKeyId: string;
      secretAccessKey: string;
      label?: string;
    },
    @Req() req: any,
  ) {
    return this.teamBackupService.connectS3Destination(req.user.id, body.teamId, body);
  }

  @Patch('team/destinations/:id')
  async updateDestination(
    @Param('id') id: string,
    @Body()
    body: {
      teamId: string;
      enabled?: boolean;
      scheduleEnabled?: boolean;
      scheduleInterval?: string;
      retentionCount?: number;
    },
    @Req() req: any,
  ) {
    return this.teamBackupService.updateDestinationSchedule(req.user.id, body.teamId, id, body);
  }

  @Delete('team/destinations/:id')
  async disconnectDestination(
    @Param('id') id: string,
    @Query('teamId') teamId: string,
    @Req() req: any,
  ) {
    return this.teamBackupService.disconnectDestination(req.user.id, teamId, id);
  }

  @Post('team/run')
  @HttpCode(HttpStatus.OK)
  async runTeamBackup(
    @Body() body: { teamId: string; destinationId?: string },
    @Req() req: any,
  ) {
    return this.teamBackupService.runTeamBackup(req.user.id, body.teamId, body.destinationId);
  }

  @Get('team/snapshots/:id/inspect')
  async inspectTeamSnapshot(
    @Param('id') id: string,
    @Query('teamId') teamId: string,
    @Req() req: any,
  ) {
    return this.teamBackupService.inspectSnapshot(req.user.id, teamId, id);
  }

  @Post('team/snapshots/:id/restore')
  @HttpCode(HttpStatus.OK)
  async restoreTeamSnapshot(
    @Param('id') id: string,
    @Body()
    body: {
      teamId: string;
      projectIds?: string[];
      databaseIds?: string[];
      edgeFunctionIds?: string[];
      bucketNames?: string[];
      s3Files?: { bucketName: string; key: string }[];
    },
    @Req() req: any,
  ) {
    return this.teamBackupService.restoreSnapshot(req.user.id, body.teamId, id, {
      projectIds: body.projectIds,
      databaseIds: body.databaseIds,
      edgeFunctionIds: body.edgeFunctionIds,
      bucketNames: body.bucketNames,
      s3Files: body.s3Files,
    });
  }

  @Delete('team/snapshots/:id')
  async deleteTeamSnapshot(
    @Param('id') id: string,
    @Query('teamId') teamId: string,
    @Req() req: any,
  ) {
    return this.teamBackupService.deleteSnapshot(req.user.id, teamId, id);
  }

  // ── Platform-Wide VPS Disaster Recovery (Platform Admin Only) ────────────────

  @Get('list')
  async listBackups(@Req() req: any) {
    await this.enforceAdmin(req);
    const backups = await this.backupService.listBackups();
    return { success: true, backups };
  }

  @Get('config')
  async getConfig(@Req() req: any) {
    await this.enforceAdmin(req);
    const config = this.backupService.getConfig();
    return { success: true, config };
  }

  @Post('create')
  @HttpCode(HttpStatus.OK)
  async triggerBackup(@Req() req: any) {
    await this.enforceAdmin(req);
    const result = await this.backupService.createBackup();
    return result;
  }

  @Get('download/:filename')
  async downloadBackup(@Param('filename') filename: string, @Res() res: express.Response, @Req() req: any) {
    await this.enforceAdmin(req);
    const filePath = this.backupService.getBackupPath(filename);
    if (!filePath) {
      throw new NotFoundException(`Backup file "${filename}" not found.`);
    }

    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.sendFile(filePath);
  }

  @Delete(':filename')
  async deleteBackup(@Param('filename') filename: string, @Req() req: any) {
    await this.enforceAdmin(req);
    const success = await this.backupService.deleteBackup(filename);
    if (!success) {
      throw new NotFoundException(`Backup file "${filename}" not found.`);
    }
    return { success: true, message: `Backup "${filename}" deleted successfully.` };
  }
}
