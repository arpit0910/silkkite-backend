import nodemailer from 'nodemailer';
import { renderAccountEmail } from './email-template.js';
/** Server-only transactional mail. Never log transport errors: they can contain credentials. */
export class AccountEmail {
    async send(to, kind, token = '', details = {}) {
        if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASSWORD)
            return false;
        const origin = new URL(process.env.FRONTEND_URL || 'https://silkkite.arogio.com');
        if (origin.protocol !== 'https:' && !(process.env.NODE_ENV !== 'production' && origin.hostname === 'localhost')) {
            throw new Error('FRONTEND_URL must use HTTPS');
        }
        const message = renderAccountEmail(kind, origin.origin, token, details);
        const transport = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port: Number(process.env.SMTP_PORT || 465),
            secure: process.env.SMTP_SECURE !== 'false',
            requireTLS: true,
            auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
            tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
            connectionTimeout: 10_000,
            greetingTimeout: 10_000,
            socketTimeout: 15_000,
            disableFileAccess: true,
            disableUrlAccess: true,
            logger: false,
            debug: false,
        });
        const result = await transport.sendMail({
            from: { name: 'SilkKite', address: process.env.SMTP_FROM || process.env.SMTP_USER },
            to: { address: to, name: '' },
            ...message,
        });
        return result.accepted.length > 0;
    }
}
//# sourceMappingURL=account-email.js.map