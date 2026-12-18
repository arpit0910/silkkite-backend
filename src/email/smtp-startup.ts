import type { SMTPServer } from 'smtp-server';
import type { EmailSandboxService } from './email-sandbox.service.js';
import { startSmtpListener } from './smtp-listener.js';

function reportUnavailable(): void {
  // Transport errors can contain certificate paths and other private settings.
  console.error('Email sandbox SMTP listener unavailable. The HTTP API remains available. Check EMAIL_SMTP_TLS_KEY, EMAIL_SMTP_TLS_CERT and the SMTP bind address/port, or set EMAIL_SMTP_ENABLED=false on HTTP-only hosts.');
}

export async function startOptionalSmtpListener(emails: EmailSandboxService): Promise<SMTPServer | null> {
  if (process.env.EMAIL_SMTP_ENABLED === 'false') {
    console.log('Email sandbox SMTP listener disabled (EMAIL_SMTP_ENABLED=false).');
    return null;
  }
  try {
    const server = await startSmtpListener(emails);
    server.on('error', reportUnavailable);
    return server;
  } catch {
    // Keep account/workspace access available; never fall back to plaintext SMTP.
    reportUnavailable();
    return null;
  }
}
