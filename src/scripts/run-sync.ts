import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { SocialSyncService } from '../modules/portfolio/social-sync.service';
import { PortfolioService } from '../modules/portfolio/portfolio.service';

async function bootstrap() {
  try {
    const app = await NestFactory.createApplicationContext(AppModule);
    const syncSvc = app.get(SocialSyncService);
    const portSvc = app.get(PortfolioService);
    
    console.log('🔄 Syncing Instagram...');
    const igPosts = await syncSvc.syncInstagram();
    console.log(`📥 Saving ${igPosts.length} IG posts to DB...`);
    const addedIg = await portSvc.saveSyncedItems(igPosts);
    console.log(`✅ Added ${addedIg} new IG posts.`);
    
    console.log('\n🔄 Syncing TikTok...');
    const tkPosts = await syncSvc.syncTikTok();
    console.log(`📥 Saving ${tkPosts.length} TikTok posts to DB...`);
    const addedTk = await portSvc.saveSyncedItems(tkPosts);
    console.log(`✅ Added ${addedTk} new TikTok posts.`);
    
    await app.close();
    console.log('\n🎉 Sincronización completa!');
  } catch (err) {
    console.error('Fatal error syncing:', err);
    process.exit(1);
  }
}

bootstrap();
