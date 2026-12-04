export const DEV_DEFAULT_JWT_SECRET = 'dev_only_local_jwt_secret_minimum_32_chars_long';
export const DEV_DEFAULT_MASTER_KEY = 'ZGV2LW9ubHktMzItYnl0ZS1rZXktY2hhbmdlLW1lISE=';
export function isProductionEnv() {
    return process.env.NODE_ENV === 'production';
}
export function getAllowedCorsOrigins() {
    const raw = process.env.CORS_ALLOWED_ORIGINS;
    const parsed = raw
        ? raw
            .split(',')
            .map((o) => o.trim())
            .filter(Boolean)
        : [];
    if (parsed.length > 0) {
        return parsed;
    }
    return isProductionEnv() ? false : true;
}
export function validateProductionSecurityConfig() {
    if (!isProductionEnv())
        return;
    const errors = [];
    const jwtSecret = process.env.JWT_SIGNING_SECRET?.trim() ?? '';
    if (!jwtSecret || jwtSecret.length < 32 || jwtSecret === DEV_DEFAULT_JWT_SECRET) {
        errors.push('JWT_SIGNING_SECRET must be set to a unique secret of at least 32 characters (not the dev default).');
    }
    const masterKey = process.env.MASTER_KEY_ENCRYPTION_KEY?.trim() ?? '';
    if (!masterKey || masterKey === DEV_DEFAULT_MASTER_KEY) {
        errors.push('MASTER_KEY_ENCRYPTION_KEY must be set to a unique 32-byte base64 key (not the dev default).');
    }
    const corsRaw = process.env.CORS_ALLOWED_ORIGINS?.trim() ?? '';
    const origins = corsRaw
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean);
    if (origins.length === 0 || origins.includes('*')) {
        errors.push('CORS_ALLOWED_ORIGINS must explicitly list allowed frontend origin(s) and must not contain "*".');
    }
    if (process.env.POSTPECKER_EXPOSE_RESET_TOKEN === 'true') {
        errors.push('POSTPECKER_EXPOSE_RESET_TOKEN must not be "true" in production.');
    }
    if ((process.env.ALLOW_LOCALHOST_EXECUTION === 'true' ||
        process.env.REMOTE_RUNNER_ALLOW_PRIVATE_CIDRS === 'true') &&
        process.env.ALLOW_UNSAFE_PRODUCTION_EGRESS !== 'true') {
        errors.push('ALLOW_LOCALHOST_EXECUTION and REMOTE_RUNNER_ALLOW_PRIVATE_CIDRS must be "false" in production to prevent SSRF.');
    }
    if (errors.length > 0) {
        throw new Error(`Production security configuration check failed:\n- ${errors.join('\n- ')}`);
    }
}
//# sourceMappingURL=security-config.js.map