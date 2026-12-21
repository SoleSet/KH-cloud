import { Module } from '@nestjs/common';
import { BackupService } from './backup.service';
import { TeamBackupService } from './team-backup.service';
import { BackupController } from './backup.controller';

import { PrismaModule } from '../prisma/prisma.module';
import { RbacService } from '../guards/rbac.service';
import { GithubAppService } from '../github-app/github-app.service';
import { StorageService } from '../storage/storage.service';

@Module({
  imports: [PrismaModule],
  controllers: [BackupController],
  providers: [BackupService, TeamBackupService, RbacService, GithubAppService, StorageService],
  exports: [BackupService, TeamBackupService],
})
export class BackupModule {}
