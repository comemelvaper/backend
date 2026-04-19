import { Test, type TestingModule } from '@nestjs/testing';
import type { Browser, Page } from 'puppeteer';
import puppeteer from 'puppeteer';
import { PuppeteerBrowserPoolService } from './puppeteer-browser-pool.service';

/**
 * Fixture helper: genera un "fake browser" controlable para los tests.
 * Mockea solo lo que el service toca: `connected`, `once('disconnected')`,
 * `newPage()` y `close()`.
 */
function createFakeBrowser(): {
  browser: Browser;
  triggerDisconnect: () => void;
  newPageMock: jest.Mock;
  closeMock: jest.Mock;
} {
  let disconnectHandler: (() => void) | undefined;
  const newPageMock = jest.fn().mockResolvedValue({} as Page);
  const closeMock = jest.fn().mockResolvedValue(undefined);

  const browser = {
    connected: true,
    once: (event: string, handler: () => void) => {
      if (event === 'disconnected') disconnectHandler = handler;
      return browser;
    },
    newPage: newPageMock,
    close: closeMock,
  } as unknown as Browser;

  return {
    browser,
    triggerDisconnect: () => {
      (browser as unknown as { connected: boolean }).connected = false;
      disconnectHandler?.();
    },
    newPageMock,
    closeMock,
  };
}

describe('PuppeteerBrowserPoolService', () => {
  let service: PuppeteerBrowserPoolService;
  let launchSpy: jest.SpyInstance;

  beforeEach(async () => {
    launchSpy = jest.spyOn(puppeteer, 'launch');

    const module: TestingModule = await Test.createTestingModule({
      providers: [PuppeteerBrowserPoolService],
    }).compile();

    service = module.get<PuppeteerBrowserPoolService>(PuppeteerBrowserPoolService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('reuses the same browser across multiple acquirePage calls', async () => {
    const fake = createFakeBrowser();
    launchSpy.mockResolvedValue(fake.browser);

    await service.acquirePage();
    await service.acquirePage();
    await service.acquirePage();

    expect(launchSpy).toHaveBeenCalledTimes(1);
    expect(fake.newPageMock).toHaveBeenCalledTimes(3);
  });

  it('serializes concurrent launches via mutex (only one puppeteer.launch)', async () => {
    const fake = createFakeBrowser();
    // Delay del launch para forzar race condition
    launchSpy.mockImplementation(
      () =>
        new Promise((resolve) => {
          setTimeout(() => resolve(fake.browser), 20);
        }),
    );

    // 5 calls concurrentes al mismo tiempo — si el mutex no funciona,
    // cada una lanzaría su propio browser.
    await Promise.all([
      service.acquirePage(),
      service.acquirePage(),
      service.acquirePage(),
      service.acquirePage(),
      service.acquirePage(),
    ]);

    expect(launchSpy).toHaveBeenCalledTimes(1);
    expect(fake.newPageMock).toHaveBeenCalledTimes(5);
  });

  it('relaunches the browser when the current one disconnects', async () => {
    const first = createFakeBrowser();
    const second = createFakeBrowser();
    launchSpy.mockResolvedValueOnce(first.browser).mockResolvedValueOnce(second.browser);

    await service.acquirePage();
    expect(launchSpy).toHaveBeenCalledTimes(1);

    // Simulamos que el browser se desconecta (crash, OOM, etc.)
    first.triggerDisconnect();

    await service.acquirePage();
    expect(launchSpy).toHaveBeenCalledTimes(2);
    expect(second.newPageMock).toHaveBeenCalledTimes(1);
  });

  it('onModuleDestroy closes the browser when one exists', async () => {
    const fake = createFakeBrowser();
    launchSpy.mockResolvedValue(fake.browser);

    await service.acquirePage();
    await service.onModuleDestroy();

    expect(fake.closeMock).toHaveBeenCalledTimes(1);
  });

  it('onModuleDestroy is a no-op when no browser has launched', async () => {
    // No llamamos acquirePage, entonces no hay browser todavía.
    await expect(service.onModuleDestroy()).resolves.toBeUndefined();
    expect(launchSpy).not.toHaveBeenCalled();
  });

  it('onModuleInit pre-warms the browser', async () => {
    const fake = createFakeBrowser();
    launchSpy.mockResolvedValue(fake.browser);

    await service.onModuleInit();

    expect(launchSpy).toHaveBeenCalledTimes(1);
  });

  it('onModuleInit swallows launch failures (retries on demand)', async () => {
    launchSpy
      .mockRejectedValueOnce(new Error('chromium missing'))
      .mockResolvedValueOnce(createFakeBrowser().browser);

    // onModuleInit NO debe lanzar — solo warn + retry on-demand.
    await expect(service.onModuleInit()).resolves.toBeUndefined();

    // acquirePage después debe reintentar y tener éxito.
    await expect(service.acquirePage()).resolves.toBeDefined();
    expect(launchSpy).toHaveBeenCalledTimes(2);
  });
});
