import { Module } from '@nestjs/common';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { PrismaModule } from '../prisma/prisma.module';
import { RbacService } from '../guards/rbac.service';
import { ProjectsService } from '../projects/projects.service';
import { DatabasesService } from '../databases/databases.service';
import { EdgeFunctionsService } from '../edge-functions/edge-functions.service';
import { StorageService } from '../storage/storage.service';
import { PlanLimitsService } from '../billing/plan-limits.service';
import { GithubAppService } from '../github-app/github-app.service';
import { NetworkingModule } from '../networking/networking.module';
import { MailService } from '../mail/mail.service';

@Module({
  imports: [PrismaModule, NetworkingModule],
  controllers: [AiController],
  providers: [
    AiService,
    RbacService,
    ProjectsService,
    DatabasesService,
    EdgeFunctionsService,
    StorageService,
    MailService,
    PlanLimitsService,
    GithubAppService,
  ],
})
export class AiModule {}
