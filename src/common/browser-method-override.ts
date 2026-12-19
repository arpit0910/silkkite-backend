import type { NextFunction, Request, Response } from 'express';

const MUTATION_METHODS = new Set(['DELETE', 'PATCH', 'PUT']);

/** Let method-restricted hosts carry browser mutations without changing route authorization. */
export function browserMethodOverride(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers['x-http-method-override'];
  if (header === undefined) { next(); return; }
  const method = typeof header === 'string' ? header.trim().toUpperCase() : '';
  if (req.method !== 'POST' || !/^\/api\/v1(?:\/|$)/.test(req.path) || !MUTATION_METHODS.has(method)) {
    res.status(400).json({ code: 'INVALID_METHOD_OVERRIDE', message: 'Only API POST requests may carry DELETE, PATCH or PUT overrides.' });
    return;
  }
  // Rewrite before Nest selects the handler. Its existing guards see the target method.
  req.method = method;
  next();
}
