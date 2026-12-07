import { z } from 'zod';
export const PASSWORD_REQUIREMENTS = 'Use 8–128 characters, including at least one letter and one number.';
export const PasswordSchema = z.string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password must be at most 128 characters.')
    .regex(/[a-zA-Z]/, 'Password must include a letter.')
    .regex(/[0-9]/, 'Password must include a number.');
//# sourceMappingURL=password-policy.js.map