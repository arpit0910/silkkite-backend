import { SMTPServer } from 'smtp-server';
import { readFile } from 'node:fs/promises';
import { EMAIL_MAX_MESSAGE_BYTES, EMAIL_SMTP_PORT } from './email-sandbox.service.js';
export async function createSmtpServer(emails) {
    const production = process.env.NODE_ENV === 'production';
    const key = process.env.EMAIL_SMTP_TLS_KEY;
    const cert = process.env.EMAIL_SMTP_TLS_CERT;
    if (production && (!key || !cert))
        throw new Error('EMAIL_SMTP_TLS_KEY and EMAIL_SMTP_TLS_CERT are required in production for SMTP STARTTLS');
    const server = new SMTPServer({
        name: process.env.EMAIL_SMTP_DOMAIN ?? 'sandbox.local',
        banner: 'SilkKite email sandbox',
        secure: false,
        // Local sandbox credentials are sent over a trusted development network;
        // don't advertise STARTTLS unless a valid certificate is configured.
        hideSTARTTLS: !key || !cert,
        authOptional: false,
        ...(key && cert ? { key: await readFile(key), cert: await readFile(cert) } : {}),
        size: EMAIL_MAX_MESSAGE_BYTES,
        disabledCommands: ['EXPN', 'VRFY'],
        onAuth(auth, session, callback) {
            if (production && !session.secure)
                return callback(new Error('STARTTLS is required before authentication'));
            void emails.authenticate(auth.username ?? '', auth.password ?? '').then((inboxId) => {
                if (!inboxId)
                    return callback(new Error('Invalid SMTP credentials'));
                callback(null, { user: inboxId });
            }).catch(() => callback(new Error('Authentication temporarily unavailable')));
        },
        onData(stream, session, callback) {
            const chunks = [];
            let total = 0;
            stream.on('data', (chunk) => {
                total += chunk.length;
                if (total > EMAIL_MAX_MESSAGE_BYTES) {
                    stream.destroy(Object.assign(new Error('Message exceeds configured size limit'), { responseCode: 552 }));
                    return;
                }
                chunks.push(chunk);
            });
            stream.once('error', (error) => callback(error.responseCode === 552 ? error : Object.assign(new Error('Unable to read message'), { responseCode: 451 })));
            stream.once('end', () => {
                const inboxId = session.user;
                if (typeof inboxId !== 'string' || !inboxId)
                    return callback(Object.assign(new Error('Authenticated inbox is unavailable'), { responseCode: 451 }));
                void emails.storeMessage(inboxId, Buffer.concat(chunks, total), session)
                    .then(() => callback(null, 'Message stored in the SilkKite sandbox'))
                    .catch((error) => callback(Object.assign(new Error(error.responseCode === 552 ? 'Message exceeds configured size limit' : error.responseCode === 452 ? 'Inbox capacity temporarily unavailable' : 'Temporary storage failure'), { responseCode: error.responseCode ?? 451 })));
            });
        },
    });
    return server;
}
export async function startSmtpListener(emails) {
    const server = await createSmtpServer(emails);
    const port = EMAIL_SMTP_PORT;
    const host = process.env.EMAIL_SMTP_BIND_HOST ?? '0.0.0.0';
    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => { server.removeListener('error', reject); resolve(); });
    });
    console.log(`Email sandbox SMTP listener on ${host}:${port}`);
    return server;
}
//# sourceMappingURL=smtp-listener.js.map