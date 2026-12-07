import { SqliteStorage } from './storage/sqlite-storage.js';
import { isPlatformAdminEmail } from './auth/platform-admin.js';
import { newId } from './auth/session.js';
let store;
try {
    if (process.env.CONFIRM_ADMIN_MFA_RESET !== 'true')
        throw new Error('Set CONFIRM_ADMIN_MFA_RESET=true only after verifying the operator’s identity.');
    store = new SqliteStorage(process.env.SQLITE_DB_PATH || './.postpecker-data/postpecker.sqlite');
    const email = process.env.PLATFORM_ADMIN_SEED_EMAIL || 'admin@silkkite.com';
    const user = store.findUserByEmail(email);
    if (!user || !isPlatformAdminEmail(user.email) || !store.isPlatformAdminSeeded(user.id))
        throw new Error('Choose an existing seeded administrator.');
    store.resetAdminMfa(user.id);
    store.recordPlatformAudit(newId('audit'), user.id, 'admin.mfa.operator-reset');
    console.log('MFA reset and sessions revoked. Sign in with the existing password and enroll a new authenticator.');
}
catch (error) {
    console.error(error instanceof Error ? error.message : 'MFA reset failed.');
    process.exitCode = 1;
}
finally {
    store?.close();
}
//# sourceMappingURL=cli-admin-mfa-reset.js.map