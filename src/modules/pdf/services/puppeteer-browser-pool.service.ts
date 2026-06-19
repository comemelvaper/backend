import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { Mutex } from 'async-mutex';
import puppeteer, { type Browser, type Page } from 'puppeteer';

/**
 * Singleton Puppeteer browser pool.
 *
 * ¿Por qué existe?
 * ─────────────────
 * Antes, cada request a `generateBudgetPreviewPdf` hacía `puppeteer.launch()` +
 * `browser.close()` → una instancia fresca de Chromium (~150-300 MB RSS) por
 * llamada. Con 5 admins generando PDFs en paralelo → RAM de Railway explotaba.
 *
 * Este servicio mantiene UN solo browser durante todo el ciclo de vida de la
 * aplicación. Cada request abre su propia `page` (ligera) y la cierra al
 * terminar — las pages NO se reusan, pero el Chromium sí.
 *
 * Tradeoffs
 * ─────────
 *  - Memoria: 1 Chromium compartido en vez de N concurrentes. RSS cae ~80%.
 *  - Latencia: first-paint del PDF más rápido (no hay cold start por request).
 *  - Robustez: si el browser crashea (OOM, Chromium bug), el `disconnected`
 *    handler lo limpia y la próxima request lo relanza. Mutex serializa launch
 *    para evitar doble-launch en concurrencia.
 */
@Injectable()
export class PuppeteerBrowserPoolService implements OnModuleInit, OnModuleDestroy {
  private readonly launchMutex = new Mutex();
  private browser: Browser | undefined;

  constructor(
    @InjectPinoLogger(PuppeteerBrowserPoolService.name)
    private readonly logger: PinoLogger,
  ) {}

  async onModuleInit(): Promise<void> {
    // Pre-warm: lanzamos Chromium en boot para que la primera request al PDF
    // tenga latencia mínima. Si falla, se reintenta on-demand en `acquirePage`.
    try {
      await this.ensureBrowser();
      this.logger.info('Puppeteer browser pre-warmed successfully.');
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Puppeteer pre-warm failed (will retry on demand): ${message}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.browser) return;
    try {
      await this.browser.close();
      this.logger.info('Puppeteer browser closed on module destroy.');
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Puppeteer browser close warning: ${message}`);
    } finally {
      this.browser = undefined;
    }
  }

  /**
   * Obtiene una nueva `Page` del browser singleton. Cada caller DEBE cerrar
   * la page en un `finally` para no leak-ear tabs.
   */
  async acquirePage(): Promise<Page> {
    const browser = await this.ensureBrowser();
    return browser.newPage();
  }

  /**
   * Garantiza que haya un browser conectado. Si no existe o se desconectó,
   * lanza uno nuevo. Mutex evita double-launch en concurrencia.
   */
  private async ensureBrowser(): Promise<Browser> {
    if (this.browser?.connected) {
      return this.browser;
    }

    return this.launchMutex.runExclusive(async () => {
      // Double-check dentro del lock — puede haberse inicializado mientras
      // esperábamos el mutex.
      if (this.browser?.connected) {
        return this.browser;
      }

      this.logger.info('Launching Puppeteer browser singleton...');
      const browser = await puppeteer.launch({
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-gpu',
          '--font-render-hinting=medium',
        ],
      });

      browser.once('disconnected', () => {
        this.logger.warn('Puppeteer browser disconnected — will relaunch on next request.');
        if (this.browser === browser) {
          this.browser = undefined;
        }
      });

      this.browser = browser;
      return browser;
    });
  }
}
