var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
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
import { EmailSandboxController } from './email/email-sandbox.controller.js';
import { EmailSandboxService } from './email/email-sandbox.service.js';
let AppModule = class AppModule {
};
AppModule = __decorate([
    Module({
        controllers: [PlatformAdminController, IdentityController, WorkspaceController, ExecutionAndSyncController, EmailSandboxController],
        providers: [
            { provide: ControlPlaneStore, useFactory: () => new ControlPlaneStore() },
            SyncGateway,
            MonitorService,
            BackupService,
            DiagnosticsService,
            EmailSandboxService,
            { provide: APP_GUARD, useClass: AuthRbacGuard },
            { provide: APP_FILTER, useClass: ApiExceptionFilter },
        ],
    })
], AppModule);
export { AppModule };
//# sourceMappingURL=app.module.js.map