import type { NextFunction, Request, Response } from 'express';
export interface RateLimitOptions {
    windowMs: number;
    max: number;
    keyPrefix: string;
}
export declare function createRateLimiter(options: RateLimitOptions): (req: Request, res: Response, next: NextFunction) => void;
