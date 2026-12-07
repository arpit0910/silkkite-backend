export function isPlatformAdminEmail(email) {
    const allowed = (process.env.PLATFORM_ADMIN_EMAILS || '').split(',').map(value => value.trim().toLowerCase()).filter(Boolean);
    return allowed.includes(email.trim().toLowerCase());
}
//# sourceMappingURL=platform-admin.js.map