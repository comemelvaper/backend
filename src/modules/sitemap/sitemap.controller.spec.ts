import { Test, TestingModule } from '@nestjs/testing';
import { SitemapController } from './sitemap.controller';
import { SitemapService } from './sitemap.service';

describe('SitemapController', () => {
  let controller: SitemapController;
  let service: SitemapService;

  const mockSitemapService = {
    generate: jest
      .fn()
      .mockResolvedValue('<?xml version="1.0" encoding="UTF-8"?><urlset></urlset>'),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [SitemapController],
      providers: [{ provide: SitemapService, useValue: mockSitemapService }],
    }).compile();

    controller = module.get<SitemapController>(SitemapController);
    service = module.get<SitemapService>(SitemapService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('getSitemap should call service.generate and send response', async () => {
    const mockResponse = {
      set: jest.fn().mockReturnThis(),
      send: jest.fn().mockReturnThis(),
    } as any;

    await controller.getSitemap(mockResponse);
    expect(service.generate).toHaveBeenCalled();
    expect(mockResponse.send).toHaveBeenCalledWith(expect.stringContaining('urlset'));
  });
});
