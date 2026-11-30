import { afterEach, describe, expect, it } from 'vitest';
import {
  DEV_DEFAULT_JWT_SECRET,
  DEV_DEFAULT_MASTER_KEY,
  getAllowedCorsOrigins,
  validateProductionSecurityConfig,
} from './auth/security-config.js';
import { getJwtSecret } from './auth/session.js';

describe('Production security config guardrails', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('allows dev defaults when NODE_ENV is not production', () => {
    process.env.NODE_ENV = 'development';
    delete process.env.JWT_SIGNING_SECRET;
    expect(() => validateProductionSecurityConfig()).not.toThrow();
    expect(getJwtSecret()).toBe(DEV_DEFAULT_JWT_SECRET);
  });

  it('rejects missing or dev-default secrets in production', () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SIGNING_SECRET = DEV_DEFAULT_JWT_SECRET;
    process.env.MASTER_KEY_ENCRYPTION_KEY = DEV_DEFAULT_MASTER_KEY;
    process.env.CORS_ALLOWED_ORIGINS = '*';
    process.env.ALLOW_LOCALHOST_EXECUTION = 'true';

    expect(() => validateProductionSecurityConfig()).toThrow(/JWT_SIGNING_SECRET/);
    expect(() => getJwtSecret()).toThrow(/JWT_SIGNING_SECRET/);
  });

  it('passes in production when strong secrets, explicit CORS, and SSRF protections are set', () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SIGNING_SECRET = 'prod-super-secret-jwt-key-at-least-32-chars!';
    process.env.MASTER_KEY_ENCRYPTION_KEY = 'cHJvZC0zMi1ieXRlLW1hc3Rlci1rZXktMTIzNDU2Nzg=';
    process.env.CORS_ALLOWED_ORIGINS = 'https://app.example.com';
    process.env.ALLOW_LOCALHOST_EXECUTION = 'false';
    process.env.REMOTE_RUNNER_ALLOW_PRIVATE_CIDRS = 'false';

    expect(() => validateProductionSecurityConfig()).not.toThrow();
    expect(getAllowedCorsOrigins()).toEqual(['https://app.example.com']);
    expect(getJwtSecret()).toBe('prod-super-secret-jwt-key-at-least-32-chars!');
  });
});
