import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import { ZodError } from 'zod';
import { ConflictError } from '../storage/sqlite-storage.js';

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<{ requestId?: string }>();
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
      const obj = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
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
}
