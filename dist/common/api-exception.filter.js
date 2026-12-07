var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
import { ControlPlaneStore } from '../storage/control-plane-store.js';
import { newId } from '../auth/session.js';
import { safeErrorFrames, safeErrorName } from './crash-report.js';
import { Catch, HttpException, Inject, HttpStatus, } from '@nestjs/common';
import { ZodError } from 'zod';
import { ConflictError } from '../storage/sqlite-storage.js';
let ApiExceptionFilter = class ApiExceptionFilter {
    store;
    constructor(store) {
        this.store = store;
    }
    recordCrash(exception, location, requestId) {
        try {
            this.store.sqlite.recordApplicationCrash({ id: newId('crash'), source: 'backend', errorName: safeErrorName(exception), location, requestId, frames: safeErrorFrames(exception) });
        }
        catch { /* Reporting must not interrupt the error response, including on database failures. */ }
    }
    catch(exception, host) {
        const ctx = host.switchToHttp();
        const res = ctx.getResponse();
        const req = ctx.getRequest();
        const requestId = req?.requestId ?? 'req-unknown';
        const location = typeof req?.route?.path === 'string' ? req.route.path.slice(0, 200) : '/unknown';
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
            if (status >= 500)
                this.recordCrash(exception, location, requestId);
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
        this.recordCrash(exception, location, requestId);
        const message = 'An unexpected server error occurred. Please try again later.';
        res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
            code: 'INTERNAL_ERROR',
            message,
            requestId,
        });
    }
};
ApiExceptionFilter = __decorate([
    Catch(),
    __param(0, Inject(ControlPlaneStore)),
    __metadata("design:paramtypes", [ControlPlaneStore])
], ApiExceptionFilter);
export { ApiExceptionFilter };
//# sourceMappingURL=api-exception.filter.js.map