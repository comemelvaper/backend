import { Test, TestingModule } from '@nestjs/testing';
import { SiteConfigController } from './site-config.controller';
import { SiteConfigService } from './site-config.service';
import { ShortCacheControlInterceptor } from '../../common/interceptors/cache-control.interceptor';
import { ExecutionContext } from '@nestjs/common';

describe('SiteConfigController', () => {
  let controller: SiteConfigController;
  let service: SiteConfigService;

  const mockConfig = { key: 'theme_text', value: 'red', description: 'desc' };

  const mockSiteConfigService = {
    getAllConfig: jest.fn(),
    getConfigBatch: jest.fn(),
    getConfig: jest.fn(),
  };

  const mockInterceptor = {
    intercept: (context: ExecutionContext, next: any) => next.handle(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [SiteConfigController],
      providers: [
        {
          provide: SiteConfigService,
          useValue: mockSiteConfigService,
        },
      ],
    })
      .overrideInterceptor(ShortCacheControlInterceptor)
      .useValue(mockInterceptor)
      .compile();

    controller = module.get<SiteConfigController>(SiteConfigController);
    service = module.get<SiteConfigService>(SiteConfigService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('getAll', () => {
    it('should return all configurations', async () => {
      mockSiteConfigService.getAllConfig.mockResolvedValue([mockConfig]);
      const result = await controller.getAll();
      expect(service.getAllConfig).toHaveBeenCalled();
      expect(result).toEqual([mockConfig]);
    });

    it('should return empty array on error', async () => {
      mockSiteConfigService.getAllConfig.mockRejectedValue(new Error('DB Error'));
      const result = await controller.getAll();
      expect(result).toEqual([]);
    });
  });

  describe('getBatch', () => {
    it('should return a map of configurations', async () => {
      const mockResult = { theme_text: 'red', theme_accent: 'blue' };
      mockSiteConfigService.getConfigBatch.mockResolvedValue(mockResult);
      const result = await controller.getBatch('theme_text,theme_accent');
      expect(service.getConfigBatch).toHaveBeenCalledWith(['theme_text', 'theme_accent']);
      expect(result).toEqual(mockResult);
    });

    it('should handle empty or malformed keys', async () => {
      mockSiteConfigService.getConfigBatch.mockResolvedValue({});
      await controller.getBatch(',, ,');
      expect(service.getConfigBatch).toHaveBeenCalledWith([]);
    });

    it('should return nulls on error', async () => {
      mockSiteConfigService.getConfigBatch.mockRejectedValue(new Error('Error'));
      const result = await controller.getBatch('a,b');
      expect(result).toEqual({ a: null, b: null });
    });
  });

  describe('getOne', () => {
    it('should return one configuration value', async () => {
      mockSiteConfigService.getConfig.mockResolvedValue('red');
      const result = await controller.getOne('theme_text');
      expect(service.getConfig).toHaveBeenCalledWith('theme_text');
      expect(result).toEqual({ value: 'red' });
    });

    it('should return null on error', async () => {
      mockSiteConfigService.getConfig.mockRejectedValue(new Error('Error'));
      const result = await controller.getOne('unknown');
      expect(result).toEqual({ value: null });
    });
  });
});
