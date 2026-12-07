const escapeHtml = (value) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
export function renderAccountEmail(kind, origin, token = '', details = {}) {
    const url = new URL('/home', origin);
    if (kind === 'reset' || kind === 'verify' || kind === 'invite')
        url.hash = new URLSearchParams({ [kind]: token }).toString();
    else if (kind === 'password-changed')
        url.searchParams.set('auth', 'login');
    const content = {
        verify: {
            subject: 'Verify your SilkKite email', title: 'Verify your email address',
            body: 'Your SilkKite account is ready. Verify your email below, and we’ll take you straight to your home page.',
            action: 'Verify email', note: 'This link expires in 24 hours and works once.',
            help: 'If you did not create this account, you can safely ignore this email.',
        },
        reset: {
            subject: 'Reset your SilkKite password', title: 'Reset your password',
            body: 'We received a request to reset your password. Use the secure link below to choose a new one.',
            action: 'Reset password', note: 'This link expires in 15 minutes and works once.',
            help: 'Did not request this? Ignore this email. Your password will stay the same.',
        },
        invite: {
            subject: `You’re invited to ${details.teamName || 'a team'} on SilkKite`, title: `Join ${details.teamName || 'your team'} on SilkKite`,
            body: `${details.invitedBy || 'A teammate'} invited you to join ${details.teamName || 'their team'} as ${details.role || 'a team member'}. Sign in or create an account using this email address, then confirm that you want to join.`,
            action: 'View invitation', note: 'This invitation works once and can be revoked by your team administrator.',
            help: 'If you do not recognize this team, you can ignore this invitation.',
        },
        welcome: {
            subject: 'Welcome to SilkKite — your email is verified', title: 'Welcome to SilkKite',
            body: 'Your email is verified. Your SilkKite workspace brings API requests, collections, environments, and testing together so you can spend more time shipping.',
            action: 'Open your workspace', note: 'Start with a request, or import a collection you already use. All platform features are free.',
            help: 'You received this confirmation because your email address was verified on SilkKite.',
        },
        'password-changed': {
            subject: 'Your SilkKite password was changed', title: 'Your password has been updated.',
            body: 'Your SilkKite password was reset successfully. Your active browser session has been signed out. Use your new password the next time you sign in.',
            action: 'Go to SilkKite', note: 'If you did not make this change, open SilkKite and use Forgot password to recover your account immediately.',
            help: 'This is an account security notification. Never share your password or recovery links.',
        },
    }[kind];
    const text = `${content.subject}\n\n${content.body}\n\n${content.action}: ${url.href}\n\n${content.note}\n\n${content.help}\n\nSilkKite · Build. Test. Ship.\n${origin}`;
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><style>
@media only screen and (max-width: 480px) {
  .email-content { padding-left:20px !important;padding-right:20px !important; }
  .email-title { font-size:26px !important;line-height:32px !important; }
  .email-action { display:block !important;text-align:center !important; }
}
</style><title>${escapeHtml(content.subject)}</title></head>
<body style="margin:0;padding:0;background-color:#f7f6f2;color:#232320;font-family:Arial,Helvetica,sans-serif;-webkit-text-size-adjust:100%">
<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all">${escapeHtml(content.body)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f7f6f2"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;border:1px solid #e1ddd7;border-radius:16px;background-color:#ffffff;overflow:hidden">
<tr><td class="email-content" style="padding:28px 28px 0"><a href="${escapeHtml(origin)}" style="font-size:22px;line-height:28px;font-weight:700;color:#232320;text-decoration:none">Silk<span style="color:#5145cd">Kite</span></a></td></tr>
<tr><td class="email-content" style="padding:32px 28px 12px"><h1 class="email-title" style="margin:0 0 20px;font-size:32px;line-height:38px;font-weight:700;color:#232320">${escapeHtml(content.title)}</h1><p style="margin:0;font-size:16px;line-height:26px;color:#514d59">${escapeHtml(content.body)}</p></td></tr>
<tr><td class="email-content" style="padding:18px 28px 26px"><table role="presentation" cellspacing="0" cellpadding="0"><tr><td bgcolor="#5145cd" style="border-radius:8px;text-align:center;mso-padding-alt:16px 24px"><a class="email-action" href="${escapeHtml(url.href)}" style="display:inline-block;padding:16px 24px;border:1px solid #5145cd;border-radius:8px;font-size:16px;line-height:20px;font-weight:700;color:#ffffff;text-decoration:none">${escapeHtml(content.action)}</a></td></tr></table></td></tr>
<tr><td class="email-content" style="padding:0 28px 28px"><p style="margin:0 0 20px;font-size:14px;line-height:23px;color:#514d59">${escapeHtml(content.note)}</p><div style="border-top:1px solid #e8e4ed;padding-top:20px"><p style="margin:0 0 10px;font-size:12px;line-height:20px;color:#625d6b">Button not working? Copy this link into your browser:</p><a href="${escapeHtml(url.href)}" style="font-size:12px;line-height:20px;color:#5145cd;word-break:break-all;overflow-wrap:anywhere">${escapeHtml(url.href)}</a></div></td></tr>
</table><table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px"><tr><td class="email-content" style="padding:24px 16px 8px;text-align:center"><p style="margin:0 0 12px;font-size:12px;line-height:20px;color:#625d6b">${escapeHtml(content.help)}</p><p style="margin:0;font-size:12px;line-height:20px;color:#625d6b">SilkKite · Your API workspace.<br><a href="${escapeHtml(origin)}" style="color:#5145cd;text-decoration:underline">${escapeHtml(new URL(origin).hostname)}</a></p></td></tr></table>
</td></tr></table></body></html>`;
    return { subject: content.subject, text, html };
}
//# sourceMappingURL=email-template.js.map