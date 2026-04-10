import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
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
  logger.error(
    'Unhandled rejection',
    reason instanceof Error ? reason.stack : String(reason),
  );
  process.exit(1);
});

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
  });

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
  // NOTE (CSP): Este servidor es una API REST pura — no sirve HTML ni ejecuta scripts
  // en el cliente. La CSP declarada aquí aplica como cabecera defensiva de profundidad
  // para el caso hipotético de que Swagger UI quede expuesto en producción.
  //
  // 'unsafe-inline' en scriptSrc se mantiene SOLO para Swagger UI (habilitado únicamente
  // en NODE_ENV=development). En producción Swagger está deshabilitado, por lo que
  // 'unsafe-inline' queda inactivo de facto. Para eliminarla definitivamente habría que
  // implementar nonces en el middleware de Swagger, lo cual queda fuera del scope actual.
  //
  // TODO (security): cuando se decida exponer Swagger en producción, implementar nonces
  // via helmet CSP nonce middleware y eliminar 'unsafe-inline' de scriptSrc.
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: [
            "'self'",
            // 'unsafe-inline' requerido por Swagger UI (solo activo en development).
            // En producción Swagger está deshabilitado — ver bloque de NODE_ENV=development abajo.
            "'unsafe-inline'",
            'https://js.stripe.com',
            'https://www.googletagmanager.com',
          ],
          styleSrc: [
            "'self'",
            "'unsafe-inline'",
            'https://fonts.googleapis.com',
          ],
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
    new ValidationPipe({ whitelist: true, transform: true }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(
    new TransformInterceptor(),
    new TimeoutInterceptor(),
  );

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
  // NOTE: the separate `marta-presupuestos` frontend (admin calculator/budgets app)
  // is deployed on Vercel and must be added to `CORS_ORIGINS` in the Railway env vars
  // as a comma-separated list (e.g.
  // `CORS_ORIGINS=https://martasubliarte.com,https://marta-presupuestos.vercel.app`).
  // Vercel preview URLs matching `*.vercel.app` that include `marta` are already
  // allowed automatically by the matcher below.
  const allowedOrigins = process.env.CORS_ORIGINS?.split(',') || [
    'http://localhost:4200',
    'https://martasubliarte.com',
    'https://www.martasubliarte.com',
  ];
  app.enableCors({
    origin: (origin, callback) => {
      // Requests without an Origin header (e.g. server-to-server, curl) are
      // only allowed in non-production environments. In production every
      // legitimate browser request MUST include an Origin header.
      if (!origin) {
        const isDev = process.env.NODE_ENV !== 'production';
        return callback(null, isDev);
      }
      // Permitir si está en la lista explícita o si es un preview de Vercel
      // restringido al proyecto marta-web.
      if (
        allowedOrigins.includes(origin) ||
        (origin.endsWith('.vercel.app') && origin.includes('marta'))
      ) {
        callback(null, true);
      } else {
        logger.warn(`CORS blocked origin: ${origin}`);
        callback(null, false);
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
