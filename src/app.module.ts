import { DiagnosticsService } from './services/diagnostics.service.js';
import { BackupService } from './services/backup.service.js';
import { MonitorService } from './services/monitor.service.js';
import { PlatformAdminController } from './modules/platform-admin.controller.js';
import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AuthRbacGuard } from './auth/auth.guard.js';
import { ApiExceptionFilter } from './common/api-exception.filter.js';
import { ExecutionAndSyncController } from './modules/execution-sync.controller.js';
import { IdentityController } from './modules/identity.controller.js';
import { SyncGateway } from './modules/sync.gateway.js';
import { WorkspaceController } from './modules/workspace.controller.js';
import { ControlPlaneStore } from './storage/control-plane-store.js';

@Module({
  controllers: [PlatformAdminController, IdentityController, WorkspaceController, ExecutionAndSyncController],
  providers: [
    { provide: ControlPlaneStore, useFactory: () => new ControlPlaneStore() },
    SyncGateway,
    MonitorService,
    BackupService,
    DiagnosticsService,
    { provide: APP_GUARD, useClass: AuthRbacGuard },
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
  ],
})
export class AppModule {}
