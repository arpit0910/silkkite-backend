import { SqliteStorage } from './storage/sqlite-storage.js';
import { seedPlatformAdmin } from './auth/seed-platform-admin.js';
let storage;
try {
    storage = new SqliteStorage(process.env.SQLITE_DB_PATH || './.postpecker-data/postpecker.sqlite');
    const { email, status } = seedPlatformAdmin(storage);
    console.log(`Platform administrator ${status}: ${email}. Sign in at /admin. Passwords are never printed.`);
}
catch {
    console.error('Admin seeding failed. Check PLATFORM_ADMIN_SEED_EMAIL, PLATFORM_ADMIN_SEED_PASSWORD (8–128 characters with a letter and number), PLATFORM_ADMIN_EMAILS, and database access.');
    process.exitCode = 1;
}
finally {
    storage?.close();
}
//# sourceMappingURL=cli-seed-admin.js.map