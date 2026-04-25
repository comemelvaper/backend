import { Test, TestingModule } from '@nestjs/testing';
import { UploadController } from './upload.controller';
import { UploadService } from './upload.service';
import { SupabaseAuthGuard } from '../auth/guards/auth.guard';
import { ImageOptimizationInterceptor } from '../../common/interceptors/image-optimization.interceptor';
import { ExecutionContext } from '@nestjs/common';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

describe('UploadController', () => {
  let controller: UploadController;
  let service: UploadService;

  const mockUploadService = {
    uploadClientFile: jest.fn(),
    uploadGuestFile: jest.fn(),
    uploadNoteImage: jest.fn(),
    uploadReviewPhotos: jest.fn(),
  };

  const mockGuard = {
    canActivate: jest.fn().mockReturnValue(true),
  };

  const mockInterceptor = {
    intercept: jest.fn().mockImplementation((context, next) => next.handle()),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [
        ThrottlerModule.forRoot([
          {
            ttl: 60,
            limit: 10,
          },
        ]),
      ],
      controllers: [UploadController],
      providers: [
        {
          provide: UploadService,
          useValue: mockUploadService,
        },
      ],
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue(mockGuard)
      .overrideGuard(ThrottlerGuard)
      .useValue(mockGuard)
      .overrideInterceptor(ImageOptimizationInterceptor)
      .useValue(mockInterceptor)
      .compile();

    controller = module.get<UploadController>(UploadController);
    service = module.get<UploadService>(UploadService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('uploadClientFile', () => {
    it('should call uploadService.uploadClientFile', async () => {
      const mockFile = {
        buffer: Buffer.from('test'),
        originalname: 'test.png',
        mimetype: 'image/png',
        size: 100,
      } as any;
      mockUploadService.uploadClientFile.mockResolvedValue({
        path: 'test/path',
        publicUrl: 'http://test.com',
      });

      const result = await controller.uploadClientFile(mockFile);

      expect(service.uploadClientFile).toHaveBeenCalledWith(mockFile);
      expect(result).toEqual({ path: 'test/path', publicUrl: 'http://test.com' });
    });
  });

  describe('uploadGuestFile', () => {
    it('should call uploadService.uploadGuestFile', async () => {
      const mockFile = {
        buffer: Buffer.from('test'),
        originalname: 'test.png',
        mimetype: 'image/png',
        size: 100,
      } as any;
      mockUploadService.uploadGuestFile.mockResolvedValue({
        path: 'guest/path',
        publicUrl: 'http://test.com',
      });

      const result = await controller.uploadGuestFile(mockFile);

      expect(service.uploadGuestFile).toHaveBeenCalledWith(mockFile);
      expect(result).toEqual({ path: 'guest/path', publicUrl: 'http://test.com' });
    });
  });

  describe('uploadReviewPhotos', () => {
    it('should call uploadService.uploadReviewPhotos with an array of files', async () => {
      const mockFiles = [
        {
          buffer: Buffer.from('test'),
          originalname: 'test.png',
          mimetype: 'image/png',
          size: 100,
        },
      ] as any[];
      mockUploadService.uploadReviewPhotos.mockResolvedValue([
        { path: 'review/path', publicUrl: 'http://test.com' },
      ]);

      const result = await controller.uploadReviewPhotos(mockFiles);

      expect(service.uploadReviewPhotos).toHaveBeenCalledWith(mockFiles);
      expect(result).toEqual([{ path: 'review/path', publicUrl: 'http://test.com' }]);
    });

    it('should throw BadRequestException if no files provided', async () => {
      await expect(controller.uploadReviewPhotos([])).rejects.toThrow(
        'Se requiere al menos una foto',
      );
    });

    it('should throw BadRequestException if files is null', async () => {
      await expect(controller.uploadReviewPhotos(null as any)).rejects.toThrow(
        'Se requiere al menos una foto',
      );
    });
  });
});
