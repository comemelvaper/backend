import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ValidationPipe, Logger } from '@nestjs/common';
import { Logger as PinoLogger } from 'nestjs-pino';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { TimeoutInterceptor } from './common/interceptors/timeout.interceptor';
import { SanitizePipe } from './common/pipes/sanitize.pipe';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import { json, urlencoded } from 'express';
const logger = new Logger('Bootstrap');

process.on('uncaughtException', (err) => {
  logger.error('Uncaught exception', err?.stack ?? String(err));
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled rejection', reason instanceof Error ? reason.stack : String(reason));
  process.exit(1);
});

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
    bufferLogs: true,
  });
  app.useLogger(app.get(PinoLogger));

  // 1. Compresión (skip media proxy — images/videos are already compressed)
  app.use(
    compression({
      filter: (req, res) => {
        if (req.url?.startsWith('/images/')) return false;
        return compression.filter(req, res);
      },
    }),
  );

  // 2. Request size limits (before other body parsers, compatible with rawBody for Stripe webhook)
  app.use(json({ limit: '10mb' }));
  app.use(urlencoded({ limit: '10mb', extended: true }));

  // 3. Seguridad
  const isDev = process.env.NODE_ENV !== 'production';
  const scriptSrc: string[] = [
    "'self'",
    'https://js.stripe.com',
    'https://www.googletagmanager.com',
  ];
  const styleSrc: string[] = ["'self'", 'https://fonts.googleapis.com'];
  // unsafe-inline only needed for Swagger UI in development
  if (isDev) {
    scriptSrc.push("'unsafe-inline'");
    styleSrc.push("'unsafe-inline'");
  }

  // Helmet security headers (CSP, etc)
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc,
          styleSrc,
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: [
            "'self'",
            'data:',
            'https://vjmkwntjiqfenexmkmnw.supabase.co',
            'https://*.supabase.co',
            'https://*.stripe.com',
            'https://lh3.googleusercontent.com',
          ],
          connectSrc: [
            "'self'",
            'https://api.stripe.com',
            'https://*.supabase.co',
            'https://vjmkwntjiqfenexmkmnw.supabase.co',
            'https://*.railway.app',
          ],
          // Stripe requires its own iframes for payment elements
          frameSrc: ['https://js.stripe.com', 'https://hooks.stripe.com'],
          objectSrc: ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false, // needed for Supabase storage and Stripe iframes
      hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
      },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      // X-Powered-By is removed by Helmet by default (hidePoweredBy: true)
    }),
  );
  app.use(cookieParser());

  // 4. Estandarización Global (Clean Architecture)
  app.useGlobalPipes(
    new SanitizePipe(),
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  // Global ErrorHandler via AllExceptionsFilter
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new TransformInterceptor(), new TimeoutInterceptor());

  // 5. Documentación Interactiva (Swagger)
  const config = new DocumentBuilder()
    .setTitle('Marta Subliarte API')
    .setDescription(
      'Ecosistema Backend para Marta Subliarte - Gestión de E-commerce y Presupuestos',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  if (process.env.NODE_ENV === 'development') {
    SwaggerModule.setup('api/docs', app, document);
  }

  // 6. CORS Dinámico y Seguro
  // Explicit CORS whitelist — no wildcard matchers allowed.
  // To permit a new origin (e.g. a new Vercel deployment), add it to the
  // CORS_ORIGINS env var in Railway as a comma-separated list.
  // Default list covers production domains and local dev ports.
  const allowedOrigins: string[] = process.env.CORS_ORIGINS?.split(',').map((o) => o.trim()) || [
    'https://martasubliarte.com',
    'https://www.martasubliarte.com',
    'https://marta-presupuestos.vercel.app',
    'http://localhost:4200',
    'http://localhost:5173',
  ];
  app.enableCors({
    origin: (origin, callback) => {
      // Requests without an Origin header (e.g. server-to-server, curl) are
      // only allowed in non-production environments. RateLimit and CORS are handled.
      // only allowed in non-production environments. In production every
      // legitimate browser request MUST include an Origin header.
      if (!origin) {
        const isDev = process.env.NODE_ENV !== 'production';
        return callback(null, isDev);
      }
      if (allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        logger.warn(`CORS blocked origin: ${origin}`);
        callback(new Error('Not allowed by CORS'));
      }
    },
    credentials: true,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    allowedHeaders: 'Content-Type, Accept, Authorization, X-Requested-With',
  });

  // 7. Graceful Shutdown
  app.enableShutdownHooks();

  const port = process.env.PORT || 3000;
  await app.listen(port, '0.0.0.0');
  logger.log(`Nest application successfully started on port: ${port}`);
  logger.log(`DOCS: http://0.0.0.0:${port}/api/docs`);
}
bootstrap();
// x-request-id and correlationId injected in app.module.ts
// Structured logging via Pino (nestjs-pino) — see LoggerModule.forRoot in app.module.ts
