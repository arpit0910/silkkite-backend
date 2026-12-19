import { Agent, setGlobalDispatcher } from 'undici';
import { executionLookup } from './engines/request-engine/egress.js';
import { DiagnosticsService } from './services/diagnostics.service.js';
import { validateProductionSecurityConfig } from './auth/security-config.js';
import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import dns from 'node:dns';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import express from 'express';
import { AppModule } from './app.module.js';
import { EmailSandboxService } from './email/email-sandbox.service.js';
import { startOptionalSmtpListener } from './email/smtp-startup.js';
import { browserMethodOverride } from './common/browser-method-override.js';
async function bootstrap() {
    validateProductionSecurityConfig();
    dns.setDefaultResultOrder('ipv4first');
    if (process.env.NODE_ENV !== 'production') {
        if (!process.env.ALLOW_LOCALHOST_EXECUTION) {
            process.env.ALLOW_LOCALHOST_EXECUTION = 'true';
        }
        if (!process.env.REMOTE_RUNNER_ALLOW_PRIVATE_CIDRS) {
            process.env.REMOTE_RUNNER_ALLOW_PRIVATE_CIDRS = 'true';
        }
    }
    setGlobalDispatcher(new Agent({ connect: { lookup: executionLookup } }));
    const app = await NestFactory.create(AppModule, { bodyParser: false });
    app.enableShutdownHooks();
    const httpAdapter = app.getHttpAdapter().getInstance();
    httpAdapter.disable('x-powered-by');
    const proxyHops = Number(process.env.TRUST_PROXY_HOPS ?? 0);
    if (!Number.isInteger(proxyHops) || proxyHops < 0 || proxyHops > 5)
        throw new Error('TRUST_PROXY_HOPS must be an integer from 0 to 5.');
    httpAdapter.set('trust proxy', proxyHops);
    const configuredOrigins = process.env.CORS_ALLOWED_ORIGINS
        ? process.env.CORS_ALLOWED_ORIGINS.split(',').map(origin => origin.trim()).filter(Boolean)
        : null;
    // CORS must cover parser and rate-limit errors, including auth preflights.
    app.enableCors({
        origin: configuredOrigins ?? (process.env.NODE_ENV === 'production' ? ['http://localhost:5173', 'http://127.0.0.1:5173'] : true),
        credentials: true,
    });
    app.use(browserMethodOverride);
    app.use(express.json({ limit: '50mb' }));
    app.use(express.urlencoded({ extended: true, limit: '50mb' }));
    app.setGlobalPrefix('api/v1');
    app.use((req, res, next) => {
        req.requestId = randomUUID();
        const started = performance.now();
        res.once('finish', () => app.get(DiagnosticsService).record(res.statusCode, performance.now() - started, req.requestId, typeof req.route?.path === 'string' ? req.route.path : 'unmatched'));
        res.setHeader('X-Request-Id', req.requestId);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('X-Frame-Options', 'DENY');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
        res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss: http: https:; frame-ancestors 'none'");
        if (process.env.NODE_ENV === 'production') {
            res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
        }
        next();
    });
    if (process.env.NODE_ENV !== 'test' && process.env.DISABLE_RATE_LIMIT !== 'true') {
        const windowMs = 60_000;
        const authBuckets = new Map();
        const apiBuckets = new Map();
        const AUTH_PATHS = new Set([
            '/api/v1/auth/login',
            '/api/v1/platform-admin/login',
            '/api/v1/auth/register',
            '/api/v1/auth/forgot-password',
            '/api/v1/auth/reset-password',
            '/api/v1/auth/verify-email',
            '/api/v1/auth/resend-verification',
            '/api/v1/auth/dev-login',
        ]);
        app.use((req, res, next) => {
            const now = Date.now();
            const ip = req.ip ||
                req.socket.remoteAddress ||
                'unknown';
            const isAuthEndpoint = AUTH_PATHS.has(req.path);
            const buckets = isAuthEndpoint ? authBuckets : apiBuckets;
            const limit = isAuthEndpoint ? 25 : 600;
            if (buckets.size > 5000) {
                for (const [key, timestamps] of buckets) {
                    if (timestamps.length === 0 || timestamps[timestamps.length - 1] < now - windowMs) {
                        buckets.delete(key);
                    }
                }
            }
            const recent = (buckets.get(ip) ?? []).filter((t) => now - t < windowMs);
            if (recent.length >= limit) {
                const retryAfter = Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000));
                res.setHeader('Retry-After', String(retryAfter));
                res.status(429).json({
                    code: 'RATE_LIMIT_EXCEEDED',
                    message: 'Too many requests, please try again later.',
                });
                return;
            }
            recent.push(now);
            buckets.set(ip, recent);
            next();
        });
    }
    if (process.env.NODE_ENV !== 'production' || process.env.ENABLE_SWAGGER === 'true') {
        const swaggerConfig = new DocumentBuilder()
            .setTitle('Postpecker Control Plane API')
            .setDescription('Self-hosted API development and testing platform REST API')
            .setVersion('0.1.0')
            .addBearerAuth()
            .build();
        const document = SwaggerModule.createDocument(app, swaggerConfig);
        SwaggerModule.setup('api/docs', app, document);
    }
    const port = process.env.PORT || 4000;
    await app.listen(port);
    console.log(`Postpecker backend listening on ${await app.getUrl()}/api/v1`);
    const smtp = await startOptionalSmtpListener(app.get(EmailSandboxService));
    if (smtp) {
        const closeSmtp = () => smtp.close();
        process.once('SIGTERM', closeSmtp);
        process.once('SIGINT', closeSmtp);
    }
}
bootstrap().catch((err) => {
    console.error('Failed to start Postpecker backend:', err);
    process.exit(1);
});
//# sourceMappingURL=main.js.map