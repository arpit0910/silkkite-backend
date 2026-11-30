import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import dns from 'node:dns';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import express, { type NextFunction, type Request, type Response } from 'express';
import { AppModule } from './app.module.js';

async function bootstrap() {
  dns.setDefaultResultOrder('ipv4first');
  if (process.env.NODE_ENV !== 'production') {
    if (!process.env.ALLOW_LOCALHOST_EXECUTION) {
      process.env.ALLOW_LOCALHOST_EXECUTION = 'true';
    }
    if (!process.env.REMOTE_RUNNER_ALLOW_PRIVATE_CIDRS) {
      process.env.REMOTE_RUNNER_ALLOW_PRIVATE_CIDRS = 'true';
    }
  }
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  app.enableShutdownHooks();
  const httpAdapter = app.getHttpAdapter().getInstance() as express.Express;
  httpAdapter.disable('x-powered-by');
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));
  app.setGlobalPrefix('api/v1');

  app.use((req: Request & { requestId?: string }, res: Response, next: NextFunction) => {
    req.requestId = (req.headers['x-request-id'] as string) || randomUUID();
    res.setHeader('X-Request-Id', req.requestId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (process.env.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  const configuredOrigins = process.env.CORS_ALLOWED_ORIGINS
    ? process.env.CORS_ALLOWED_ORIGINS.split(',')
        .map((o) => o.trim())
        .filter(Boolean)
    : null;

  app.enableCors({
    origin: configuredOrigins ?? (process.env.NODE_ENV === 'production' ? ['http://localhost:5173', 'http://127.0.0.1:5173'] : true),
    credentials: true,
  });

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Postpecker Control Plane API')
    .setDescription('Self-hosted API development and testing platform REST API')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port);
  console.log(`Postpecker backend listening on http://localhost:${port}/api/v1`);
}

bootstrap().catch((err) => {
  console.error('Failed to start Postpecker backend:', err);
  process.exit(1);
});
