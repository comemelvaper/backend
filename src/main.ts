import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { SanitizePipe } from './common/pipes/sanitize.pipe';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import { json, urlencoded } from 'express';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
  });

  // 1. Compresión (antes de cualquier otro middleware)
  app.use(compression());

  // 2. Request size limits (before other body parsers, compatible with rawBody for Stripe webhook)
  app.use(json({ limit: '10mb' }));
  app.use(urlencoded({ limit: '10mb', extended: true }));

  // 3. Seguridad
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'", 'https://js.stripe.com'],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: [
            "'self'",
            'data:',
            'https://vjmkwntjiqfenexmkmnw.supabase.co',
            'https://*.supabase.co',
          ],
          connectSrc: [
            "'self'",
            'https://api.stripe.com',
            'https://*.supabase.co',
            'https://vjmkwntjiqfenexmkmnw.supabase.co',
          ],
          frameSrc: ["'none'"],
          objectSrc: ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false, // needed for Supabase storage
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
  app.useGlobalInterceptors(new TransformInterceptor());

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
  const allowedOrigins = process.env.CORS_ORIGINS?.split(',') || [
    'http://localhost:4200',
  ];
  app.enableCors({
    origin: (origin, callback) => {
      // Permitir si está en la lista o si es un subdominio de vercel.app
      if (
        !origin ||
        allowedOrigins.includes(origin) ||
        (origin.endsWith('.vercel.app') && origin.includes('marta-web'))
      ) {
        callback(null, true);
      } else {
        callback(new Error('Origin not allowed by CORS'));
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
