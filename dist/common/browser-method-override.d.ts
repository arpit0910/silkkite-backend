import type { NextFunction, Request, Response } from 'express';
/** Let method-restricted hosts carry browser mutations without changing route authorization. */
export declare function browserMethodOverride(req: Request, res: Response, next: NextFunction): void;
