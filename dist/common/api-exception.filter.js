var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
import { Catch, HttpException, HttpStatus, } from '@nestjs/common';
import { ZodError } from 'zod';
import { ConflictError } from '../storage/sqlite-storage.js';
let ApiExceptionFilter = class ApiExceptionFilter {
    catch(exception, host) {
        const ctx = host.switchToHttp();
        const res = ctx.getResponse();
        const req = ctx.getRequest();
        const requestId = req?.requestId ?? 'req-unknown';
        if (exception instanceof ZodError) {
            res.status(HttpStatus.BAD_REQUEST).json({
                code: 'VALIDATION_ERROR',
                message: 'Request validation failed',
                requestId,
                fieldErrors: exception.issues.map((i) => ({
                    field: i.path.join('.') || 'body',
                    message: i.message,
                })),
            });
            return;
        }
        if (exception instanceof ConflictError) {
            res.status(HttpStatus.CONFLICT).json({
                code: exception.code,
                message: exception.message,
                requestId,
                serverRevision: exception.serverVersion,
                serverState: exception.serverState,
            });
            return;
        }
        if (exception instanceof HttpException) {
            const status = exception.getStatus();
            const body = exception.getResponse();
            const obj = typeof body === 'object' && body !== null ? body : {};
            res.status(status).json({
                code: String(obj.code ?? `HTTP_${status}`),
                message: String(obj.message ?? exception.message),
                requestId,
                fieldErrors: Array.isArray(obj.fieldErrors) ? obj.fieldErrors : undefined,
            });
            return;
        }
        const message = exception instanceof Error ? exception.message : 'Internal server error';
        res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
            code: 'INTERNAL_ERROR',
            message,
            requestId,
        });
    }
};
ApiExceptionFilter = __decorate([
    Catch()
], ApiExceptionFilter);
export { ApiExceptionFilter };
//# sourceMappingURL=api-exception.filter.js.map