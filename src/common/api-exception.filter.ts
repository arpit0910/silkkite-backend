import { ControlPlaneStore } from '../storage/control-plane-store.js';
import { newId } from '../auth/session.js';
import { safeErrorFrames, safeErrorName } from './crash-report.js';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Inject,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import { ZodError } from 'zod';
import { ConflictError } from '../storage/sqlite-storage.js';

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  constructor(@Inject(ControlPlaneStore) private readonly store: ControlPlaneStore) {}
  private recordCrash(exception: unknown, location: string, requestId: string) {
    try {
      this.store.sqlite.recordApplicationCrash({ id: newId('crash'), source: 'backend', errorName: safeErrorName(exception), location, requestId, frames: safeErrorFrames(exception) });
    } catch { /* Reporting must not interrupt the error response, including on database failures. */ }
  }
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<{ requestId?: string; route?: { path?: string } }>();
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
      if (status >= 500) this.recordCrash(exception, location, requestId);
      const body = exception.getResponse();
      const obj = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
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
}
