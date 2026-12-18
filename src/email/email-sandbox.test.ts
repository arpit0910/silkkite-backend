import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SMTPServerSession } from 'smtp-server';
import { ControlPlaneStore } from '../storage/control-plane-store.js';
import { EmailSandboxService } from './email-sandbox.service.js';
import type { SyncGateway } from '../modules/sync.gateway.js';

describe('EmailSandboxService', () => {
  const stores: ControlPlaneStore[] = [];
  const make = () => {
    vi.stubEnv('MASTER_KEY_ENCRYPTION_KEY', 'email-sandbox-test-encryption-key');
    const store = new ControlPlaneStore(':memory:');
    stores.push(store);
    const gateway = { emitEmailUpdate: vi.fn() } as unknown as SyncGateway;
    return { store, service: new EmailSandboxService(store,gateway), gateway };
  };
  afterEach(() => { for (const store of stores.splice(0)) store.onModuleDestroy(); vi.unstubAllEnvs(); });

  it('stores the original, parsed MIME parts, inline images, envelope recipients, and attachments in workspace-owned SQLite data', async () => {
    const {store,service,gateway}=make();
    const inbox=await service.createInbox('org-default','ws-default','user-local-owner','Welcome mail');
    const raw=Buffer.from([
      'From: Build Bot <bot@example.test>',
      `To: ${inbox.address}`,
      'Cc: qa@example.test',
      'Subject: Encoded =?UTF-8?Q?welcome?=',
      'MIME-Version: 1.0',
      'Content-Type: multipart/related; boundary="test-boundary"',
      '',
      '--test-boundary',
      'Content-Type: text/html; charset=utf-8',
      '',
      '<h1>Hello</h1><img src="cid:logo@example.test">',
      '--test-boundary',
      'Content-Type: image/png; name="logo.png"',
      'Content-Disposition: inline; filename="logo.png"',
      'Content-ID: <logo@example.test>',
      'Content-Transfer-Encoding: base64',
      '',
      'aGVsbG8=',
      '--test-boundary--',
      '',
    ].join('\r\n'));
    const session={envelope:{rcptTo:[{address:inbox.address},{address:'hidden@example.test'}]}} as SMTPServerSession;
    await service.storeMessage(inbox.id,raw,session);
    const page=service.listMessages('org-default',inbox.id,'welcome',25,0)!;
    expect(page.total).toBe(1);
    expect(page.items[0]?.from[0]?.address).toBe('bot@example.test');
    expect(page.items[0]?.envelopeRecipients).toContain('hidden@example.test');
    const message=service.getMessage('org-default',inbox.id,String(page.items[0]?.id))!;
    expect(message.subject).toBe('Encoded welcome');
    expect(message.html).toContain('data:image/png;base64,aGVsbG8=');
    expect(message.attachments[0]).toMatchObject({filename:'logo.png',isInline:true});
    expect(service.attachment('org-default',inbox.id,String(message.id),String(message.attachments[0]?.id))?.data.toString()).toBe('hello');
    expect(service.source('org-default',inbox.id,String(message.id))?.equals(raw)).toBe(true);
    expect(service.getMessage('org-other',inbox.id,String(message.id))).toBeNull();
    expect(service.listMessages('org-other',inbox.id,'',25,0)).toBeNull();
    expect(gateway.emitEmailUpdate).toHaveBeenCalledWith('org-default',expect.objectContaining({inboxId:inbox.id,messageId:message.id}));
    expect(store.sqlite.listEmailInboxes('org-default','ws-default')[0]?.storage_bytes).toBeGreaterThan(raw.length);
  });

  it('hashes credentials, rotates them, and deletes email data with the inbox', async () => {
    const {store,service}=make();
    const inbox=await service.createInbox('org-default','ws-default','user-local-owner','Preview inbox');
    expect(store.sqlite.findEmailInboxByUsername(inbox.smtp.username!)?.password_hash).not.toBe(inbox.password);
    expect(await service.authenticate(inbox.smtp.username!,inbox.password)).toBe(inbox.id);
    expect(await service.authenticate(inbox.smtp.username!,'wrong')).toBeNull();
    expect(service.settings('org-default', inbox.id)?.password).toBe(inbox.password);
    expect(store.sqlite.findEmailInboxByUsername(inbox.smtp.username!)?.password_ciphertext).not.toBe(inbox.password);
    const rotated=await service.rotateCredentials('org-default',inbox.id);
    expect(rotated).not.toBeNull();
    expect(await service.authenticate(inbox.smtp.username!,inbox.password)).toBeNull();
    expect(await service.authenticate(rotated!.smtp.username!,rotated!.password)).toBe(inbox.id);
    expect(service.settings('org-default', inbox.id)?.password).toBe(rotated!.password);
    expect(service.deleteInbox('org-default',inbox.id)).toBe(true);
    expect(service.settings('org-default',inbox.id)).toBeNull();
    expect(store.sqlite.listEmailInboxes('org-default','ws-default')).toHaveLength(0);
  });
});
