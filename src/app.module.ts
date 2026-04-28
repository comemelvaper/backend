import { Module, MiddlewareConsumer, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import * as Joi from 'joi';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { CacheModule } from '@nestjs/cache-manager';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { APP_GUARD, APP_INTERCEPTOR, APP_FILTER } from '@nestjs/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { SupabaseModule } from './common/supabase/supabase.module';
import { ProductsModule } from './modules/products/products.module';
import { OrdersModule } from './modules/orders/orders.module';
import { AuthModule } from './modules/auth/auth.module';
import { BudgetsModule } from './modules/budgets/budgets.module';
import { CouponsModule } from './modules/coupons/coupons.module';
import { AdminModule } from './modules/admin/admin.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { SiteConfigModule } from './modules/site-config/site-config.module';
import { ProfilesModule } from './modules/profiles/profiles.module';
import { PromosModule } from './modules/promos/promos.module';
import { UploadModule } from './modules/upload/upload.module';
import { OutreachModule } from './modules/outreach/outreach.module';
import { SpecialEventsModule } from './modules/special-events/special-events.module';
import { AiAgentModule } from './modules/ai-agent/ai-agent.module';
import { PdfModule } from './modules/pdf/pdf.module';
import { NewsletterModule } from './modules/newsletter/newsletter.module';
import { BlogModule } from './modules/blog/blog.module';
import { PortfolioModule } from './modules/portfolio/portfolio.module';
import { ConversationsModule } from './modules/conversations/conversations.module';
import { CustomRequestsModule } from './modules/custom-requests/custom-requests.module';
import { WorkTrackerModule } from './modules/work-tracker/work-tracker.module';
import { WishlistModule } from './modules/wishlist/wishlist.module';
import { ReviewsModule } from './modules/reviews/reviews.module';
import { SitemapModule } from './modules/sitemap/sitemap.module';
import { ImagesModule } from './modules/images/images.module';
import { PagesModule } from './modules/pages/pages.module';
import { CostProductsModule } from './modules/cost-products/cost-products.module';
import { AdminNotesModule } from './modules/admin-notes/admin-notes.module';
import { CorrelationIdMiddleware } from './common/middleware/correlation-id.middleware';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { PerformanceInterceptor } from './common/interceptors/performance.interceptor';
import { ImageUrlTransformInterceptor } from './common/interceptors/image-url-transform.interceptor';
import { CacheInvalidationListener } from './common/listeners/cache-invalidation.listener';
import { LoggerModule } from 'nestjs-pino';

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
        transport:
          process.env.NODE_ENV !== 'production'
            ? { target: 'pino-pretty', options: { singleLine: true, colorize: true } }
            : undefined,
        redact: {
          paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            'req.headers["x-api-key"]',
            'req.body.password',
            'req.body.token',
            'req.body.newPassword',
            'req.body.oldPassword',
            'res.headers["set-cookie"]',
          ],
          censor: '[REDACTED]',
        },
        serializers: {
          req: (req: { id?: string; method?: string; url?: string; remoteAddress?: string }) => ({
            id: req.id,
            method: req.method,
            url: req.url,
            remoteAddress: req.remoteAddress,
          }),
          res: (res: { statusCode?: number }) => ({
            statusCode: res.statusCode,
          }),
        },
        autoLogging: {
          ignore: (req: { url?: string }) =>
            req.url === '/health' || req.url === '/metrics' || req.url === '/favicon.ico',
        },
      },
    }),
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: Joi.object({
        // --- Variables críticas (la app NO arranca sin estas) ---
        SUPABASE_URL: Joi.string().uri().required(),
        SUPABASE_SERVICE_ROLE_KEY: Joi.string().required(),
        // Anon key: accept new canonical name OR legacy name (migration period).
        // At least one must be present; both can coexist during rollout.
        SUPABASE_ANON_KEY: Joi.string().optional(),
        SUPABASE_KEY: Joi.string().optional(),
        JWT_SECRET: Joi.string().min(32).optional(),
        NODE_ENV: Joi.string().valid('development', 'production', 'test').required(),

        // --- Variables opcionales con defaults ---
        PORT: Joi.number().integer().positive().default(3000),

        // --- Variables opcionales sin default (no crashean) ---
        WHATSAPP_APP_SECRET: Joi.string().optional(),
        STRIPE_SECRET_KEY: Joi.string().optional(),
      }),
      validationOptions: {
        abortEarly: true,
      },
    }),
    CacheModule.register({
      isGlobal: true,
      ttl: 86_400_000, // 24h — cache-manager v7 uses milliseconds
      max: 1000,
    }),
    ThrottlerModule.forRoot([
      {
        name: 'short',
        ttl: 60000,
        limit: 120,
        skipIf: (): boolean => process.env['NODE_ENV'] !== 'production',
      },
      {
        name: 'long',
        ttl: 900000,
        limit: 1000,
        skipIf: (): boolean => process.env['NODE_ENV'] !== 'production',
      },
    ]),
    ScheduleModule.forRoot(),
    EventEmitterModule.forRoot(),
    SupabaseModule,
    ProductsModule,
    OrdersModule,
    AuthModule,
    BudgetsModule,
    CouponsModule,
    AdminModule,
    UploadModule,
    NotificationsModule,
    CategoriesModule,
    SiteConfigModule,
    ProfilesModule,
    PromosModule,
    OutreachModule,
    SpecialEventsModule,
    AiAgentModule,
    PdfModule,
    NewsletterModule,
    BlogModule,
    PortfolioModule,
    ConversationsModule,
    CustomRequestsModule,
    WorkTrackerModule,
    WishlistModule,
    ReviewsModule,
    SitemapModule,
    ImagesModule,
    PagesModule,
    CostProductsModule,
    AdminNotesModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    CacheInvalidationListener,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: PerformanceInterceptor },
    { provide: APP_INTERCEPTOR, useClass: ImageUrlTransformInterceptor },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(CorrelationIdMiddleware).forRoutes('*');
  }
}
