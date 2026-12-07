import { DatabaseSync, backup } from 'node:sqlite';
import { resolve } from 'node:path';
import { chmodSync, existsSync } from 'node:fs';
let source;
try {
    if (process.env.CONFIRM_OFFLINE_RESTORE !== 'true')
        throw new Error('Stop the backend, then set CONFIRM_OFFLINE_RESTORE=true.');
    const from = resolve(process.env.BACKUP_RESTORE_FILE || ''), target = resolve(process.env.SQLITE_DB_PATH || './.postpecker-data/postpecker.sqlite');
    if (!process.env.BACKUP_RESTORE_FILE || !existsSync(from) || from === target)
        throw new Error('Choose an existing, separate BACKUP_RESTORE_FILE.');
    source = new DatabaseSync(from, { readOnly: true });
    const check = source.prepare('PRAGMA integrity_check').get();
    if (check.integrity_check !== 'ok')
        throw new Error('Backup integrity verification failed.');
    if (existsSync(target)) {
        const previous = new DatabaseSync(target, { readOnly: true });
        try {
            const safety = target + '.before-restore-' + Date.now() + '.sqlite';
            await backup(previous, safety);
            chmodSync(safety, 0o600);
        }
        finally {
            previous.close();
        }
    }
    await backup(source, target);
    chmodSync(target, 0o600);
    console.log('Database restored. Restart the backend and verify administrator and workspace access.');
}
catch (error) {
    console.error(error instanceof Error ? error.message : 'Restore failed.');
    process.exitCode = 1;
}
finally {
    source?.close();
}
//# sourceMappingURL=cli-restore.js.map