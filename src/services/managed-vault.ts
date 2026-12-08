import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { openSecret } from '../auth/encryption.js';
import type { SecretProvider } from '../contracts/index.js';
import type { SqliteStorage } from '../storage/sqlite-storage.js';
export function secretContext(workspaceId: string, ownerId: string, name: string) { return `vault:${workspaceId}:${ownerId}:${name}`; }
export function resolveManagedSecret(store: SqliteStorage, workspaceId: string, userId: string, reference: string) {
  const match = /^vault:\/\/(team|personal)\/([A-Za-z0-9_.-]{1,100})$/.exec(reference);
  if (!match) throw new BadRequestException({ code: 'INVALID_SECRET_REFERENCE', message: 'Use vault://team/name or vault://personal/name.' });
  if (match[1] === 'personal' && !userId) throw new NotFoundException({ code: 'PERSONAL_SECRET_UNAVAILABLE', message: 'Scheduled checks require team secrets.' });
  const ownerId = match[1] === 'team' ? '' : userId;
  const secret = store.listManagedSecrets(workspaceId, userId).find(item => item.ownerId === ownerId && item.name === match[2]);
  if (!secret) throw new NotFoundException({ code: 'SECRET_NOT_FOUND', message: 'The runtime secret is unavailable to this account.' });
  return { value: openSecret(secret.ciphertext, secretContext(workspaceId, ownerId, secret.name)), origins: JSON.parse(secret.originsJson) as string[] };
}
export function createManagedSecretProvider(store: SqliteStorage, workspaceId: string, userId: string) {
  const restrictions: string[][] = [];
  const sensitiveValues = new Set<string>();
  const provider: SecretProvider = {
    async getSecret(reference) { const secret = resolveManagedSecret(store, workspaceId, userId, reference); restrictions.push(secret.origins); sensitiveValues.add(secret.value); return secret.value; },
    async setSecret() { throw new Error('Use the workspace vault to rotate secrets.'); },
    async deleteSecret() { throw new Error('Use the workspace vault to delete secrets.'); },
  };
  return { provider, sensitiveValues, checkTarget(url: URL) { if (restrictions.some(origins => !origins.includes(url.origin))) throw new ForbiddenException({ code: 'SECRET_ORIGIN_BLOCKED', message: 'A runtime secret is restricted to another API origin.' }); } };
}
