import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);

  // 1. Seguridad
  app.use(helmet());
  app.use(cookieParser());
  app.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 100 }));

  // 2. Estandarización Global (Clean Architecture)
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new TransformInterceptor());

  // 3. Documentación Interactiva (Swagger)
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

  // 4. CORS
  const allowedOrigins = process.env.CORS_ORIGINS?.split(',') || ['http://localhost:4200'];
  app.enableCors({ origin: allowedOrigins, credentials: true });

  const port = process.env.PORT || 3000;
  await app.listen(port);
  logger.log(`🚀 API: http://localhost:${port}`);
  logger.log(`📚 DOCS: http://localhost:${port}/api/docs`);
}
bootstrap();
