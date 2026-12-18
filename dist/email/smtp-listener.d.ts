import { SMTPServer } from 'smtp-server';
import type { EmailSandboxService } from './email-sandbox.service.js';
export declare function createSmtpServer(emails: EmailSandboxService): Promise<SMTPServer>;
export declare function startSmtpListener(emails: EmailSandboxService): Promise<SMTPServer>;
