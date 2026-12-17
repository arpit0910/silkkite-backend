import nodemailer from 'nodemailer';
/** No response bodies, destination credentials or transport exceptions leave this function. */
export async function sendMonitorEmail(to, name, recovered) {
    if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASSWORD)
        return false;
    const safeName = name.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const heading = recovered ? 'Your monitor has recovered' : 'Your monitor needs attention';
    const transport = nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 465), secure: process.env.SMTP_SECURE !== 'false', requireTLS: true,
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }, tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true }, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000, disableFileAccess: true, disableUrlAccess: true, logger: false, debug: false });
    try {
        const result = await transport.sendMail({ from: { name: 'SilkKite Monitoring', address: process.env.SMTP_FROM || process.env.SMTP_USER }, to: { address: to, name: '' }, subject: `SilkKite: ${recovered ? 'Recovered' : 'Check failed'} · ${name}`,
            text: `${heading}\n\n${name}\n\nOpen SilkKite Monitoring to review recent checks and notification settings.`,
            html: `<div style="background:#f5f0e9;padding:40px 20px;font-family:Arial,sans-serif;color:#332b27"><div style="max-width:560px;margin:auto;background:#fffcf8;padding:32px;border:1px solid #d6c7b8;border-radius:12px"><p style="color:#984b34;font-size:14px;font-weight:bold">SILKKITE / MONITORING</p><h1 style="font-size:26px;line-height:1.25">${heading}</h1><p style="font-size:18px">${safeName}</p><p style="line-height:1.6;color:#705d51">Open Monitoring in your SilkKite workspace to review the check history and alert settings.</p></div></div>` });
        return result.accepted.length > 0;
    }
    catch {
        return false;
    }
    finally {
        transport.close();
    }
}
//# sourceMappingURL=monitor-email.js.map