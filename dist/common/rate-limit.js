export function createRateLimiter(options) {
    const buckets = new Map();
    const maxEntries = 10_000;
    return (req, res, next) => {
        if (process.env.NODE_ENV === 'test' || process.env.VITEST) {
            next();
            return;
        }
        const now = Date.now();
        if (buckets.size >= maxEntries) {
            for (const [key, bucket] of buckets) {
                if (bucket.resetAt <= now) {
                    buckets.delete(key);
                }
            }
            if (buckets.size >= maxEntries) {
                const firstKey = buckets.keys().next().value;
                if (firstKey)
                    buckets.delete(firstKey);
            }
        }
        const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
        const key = `${options.keyPrefix}:${clientIp}`;
        const existing = buckets.get(key);
        if (!existing || existing.resetAt <= now) {
            buckets.set(key, { count: 1, resetAt: now + options.windowMs });
            next();
            return;
        }
        existing.count += 1;
        if (existing.count > options.max) {
            const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
            res.setHeader('Retry-After', String(retryAfterSec));
            res.status(429).json({
                code: 'RATE_LIMITED',
                message: 'Too many requests, please try again later.',
            });
            return;
        }
        next();
    };
}
//# sourceMappingURL=rate-limit.js.map