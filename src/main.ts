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

async function bootstrap() {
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
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "https:"],
        connectSrc: ["'self'", "https://*.supabase.co", "https://api.stripe.com"],
      },
    },
    crossOriginEmbedderPolicy: false, // needed for external images
  }));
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
    .setTitle('martaDesigns API')
    .setDescription(
      'Ecosistema Backend para martaDesigns - Gestión de E-commerce y Presupuestos',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  // 6. CORS
  const allowedOrigins = process.env.CORS_ORIGINS?.split(',') || ['http://localhost:4200'];
  app.enableCors({ origin: allowedOrigins, credentials: true });

  // 7. Graceful Shutdown
  app.enableShutdownHooks();

  const port = process.env.PORT || 3000;
  await app.listen(port);
  logger.log(`API: http://localhost:${port}`);
  logger.log(`DOCS: http://localhost:${port}/api/docs`);

  // Signal handlers for graceful shutdown
  const shutdown = async (signal: string) => {
    logger.log(`Received ${signal}. Closing application gracefully...`);
    await app.close();
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
bootstrap();
