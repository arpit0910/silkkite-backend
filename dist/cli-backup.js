import 'reflect-metadata';
import { ControlPlaneStore } from './storage/control-plane-store.js';
import { BackupService } from './services/backup.service.js';
const store = new ControlPlaneStore();
try {
    const service = new BackupService(store);
    console.log(`Backup created and verified: ${await service.create()}`);
}
catch {
    console.error('Backup failed. Check database access, free disk space, and BACKUP_DIR.');
    process.exitCode = 1;
}
finally {
    store.onModuleDestroy();
}
//# sourceMappingURL=cli-backup.js.map