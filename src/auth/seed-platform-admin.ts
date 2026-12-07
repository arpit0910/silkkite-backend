import { z } from 'zod';
import { newId } from './session.js';
import { hashPassword } from './password.js';
import { PasswordSchema } from './password-policy.js';
import { isPlatformAdminEmail } from './platform-admin.js';
import type { SqliteStorage } from '../storage/sqlite-storage.js';

export function seedPlatformAdmin(storage: SqliteStorage) {
  const email = z.string().trim().email().parse(process.env.PLATFORM_ADMIN_SEED_EMAIL || 'admin@silkkite.com').toLowerCase();
  const password = PasswordSchema.parse(process.env.PLATFORM_ADMIN_SEED_PASSWORD);
  if (!isPlatformAdminEmail(email)) throw new Error('The seed email must be included in PLATFORM_ADMIN_EMAILS.');
  const status = storage.seedPlatformAdmin({ id: newId('usr'), email, displayName: 'Platform Administrator', passwordHash: hashPassword(password) });
  return { email, status };
}
