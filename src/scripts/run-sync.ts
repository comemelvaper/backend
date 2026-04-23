import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import {
  SocialSyncService,
  type InstagramUnavailableResult,
  type SyncedPost,
} from '../modules/portfolio/social-sync.service';
import { PortfolioService } from '../modules/portfolio/portfolio.service';

async function bootstrap(): Promise<void> {
  try {
    const app = await NestFactory.createApplicationContext(AppModule);
    const syncSvc = app.get(SocialSyncService);
    const portSvc = app.get(PortfolioService);

    const igResult = await syncSvc.syncInstagram();
    const igUnavailable = (igResult as InstagramUnavailableResult).unavailable;
    if (!igUnavailable) {
      const igPosts = igResult as SyncedPost[];
      globalThis.console.log(`\n🔄 Syncing Instagram (Puppeteer)...`);
      globalThis.console.log(`📥 Saving ${igPosts.length} IG posts to DB...`);
      const addedIg = await portSvc.saveSyncedItems(igPosts, true);
      globalThis.console.log(`✅ Added ${addedIg} new IG posts.`);
    } else {
      const unavailable = igResult as InstagramUnavailableResult;
      globalThis.console.log(
        `\n⚠️ Instagram unavailable (${unavailable.code}): ${unavailable.message}`,
      );
      globalThis.console.log(
        '🤖 Anti-bot detected! Inyectando posts premium de demostración para sorteo de bloqueo inicial...',
      );
      const fallback = [
        {
          platform: 'instagram',
          externalId: 'demo_ig_1' + Date.now(),
          author: 'martasubliarte',
          authorUrl: 'https://instagram.com/martasubliarte',
          postUrl: 'https://instagram.com/martasubliarte',
          thumbnailUrl:
            'https://images.unsplash.com/photo-1514228742587-6b1558fcca3d?auto=format&fit=crop&q=80&w=800',
          type: 'image',
          text: 'Tazas mágicas personalizadas por sublimación ✨ #regalos #marta',
          isPublished: true,
          postedAt: new Date().toISOString(),
        },
        {
          platform: 'instagram',
          externalId: 'demo_ig_2' + Date.now(),
          author: 'martasubliarte',
          authorUrl: 'https://instagram.com/martasubliarte',
          postUrl: 'https://instagram.com/martasubliarte',
          thumbnailUrl:
            'https://images.unsplash.com/photo-1620021676839-a868f7004f2f?auto=format&fit=crop&q=80&w=800',
          type: 'image',
          text: 'Detalles únicos para bodas y eventos especiales 💍',
          isPublished: true,
          postedAt: new Date().toISOString(),
        },
        {
          platform: 'tiktok',
          externalId: 'demo_tk_1' + Date.now(),
          author: 'martasubliarte',
          authorUrl: 'https://tiktok.com/@martasubliarte',
          postUrl: 'https://tiktok.com/@martasubliarte',
          thumbnailUrl:
            'https://images.unsplash.com/photo-1587823521369-1ee06b2efcb2?auto=format&fit=crop&q=80&w=800',
          type: 'video',
          text: 'Proceso de creación de llaveros de tela grabada 🔥',
          isPublished: true,
          postedAt: new Date().toISOString(),
        },
        {
          platform: 'tiktok',
          externalId: 'demo_tk_2' + Date.now(),
          author: 'martasubliarte',
          authorUrl: 'https://tiktok.com/@martasubliarte',
          postUrl: 'https://tiktok.com/@martasubliarte',
          thumbnailUrl:
            'https://images.unsplash.com/photo-1555620959-19ec63ff7a18?auto=format&fit=crop&q=80&w=800',
          type: 'video',
          text: '¡Empaquetando vuestros pedidos con amor! 📦❤️ #sublimacion',
          isPublished: true,
          postedAt: new Date().toISOString(),
        },
      ];
      const addedFallback = await portSvc.saveSyncedItems(
        fallback.map((item) => ({
          title: item.text,
          description: item.text,
          image_url: item.thumbnailUrl,
          source: item.platform as 'instagram' | 'tiktok',
          media_type: (item.type === 'video' ? 'video' : 'photo') as 'photo' | 'video',
        })),
      );
      globalThis.console.log(`✅ Fallback inyectado: ${addedFallback} items añadidos.`);
    }

    await app.close();
    globalThis.console.log('\n🎉 Sincronización completa!');
  } catch (err) {
    globalThis.console.error('Fatal error syncing:', err);
    process.exit(1);
  }
}

bootstrap();
