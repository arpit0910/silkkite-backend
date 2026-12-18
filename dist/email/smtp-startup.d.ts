import type { SMTPServer } from 'smtp-server';
import type { EmailSandboxService } from './email-sandbox.service.js';
export declare function startOptionalSmtpListener(emails: EmailSandboxService): Promise<SMTPServer | null>;
