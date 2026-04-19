import { Module, Global } from '@nestjs/common';
import { PdfService } from './pdf.service';
import { PuppeteerBrowserPoolService } from './services/puppeteer-browser-pool.service';

@Global()
@Module({
  providers: [PdfService, PuppeteerBrowserPoolService],
  exports: [PdfService],
})
export class PdfModule {}
