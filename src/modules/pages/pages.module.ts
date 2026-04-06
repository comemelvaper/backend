import { Module } from '@nestjs/common';
import { PagesController } from './pages.controller';
import { PagesService } from './pages.service';
import { SiteConfigModule } from '../site-config/site-config.module';
import { CategoriesModule } from '../categories/categories.module';
import { ProductsModule } from '../products/products.module';

@Module({
  imports: [SiteConfigModule, CategoriesModule, ProductsModule],
  controllers: [PagesController],
  providers: [PagesService],
})
export class PagesModule {}
