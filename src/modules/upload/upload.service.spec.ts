import { Test, TestingModule } from '@nestjs/testing';
import { InternalServerErrorException, BadRequestException, Logger } from '@nestjs/common';
import { UploadService } from './upload.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import sharp from 'sharp';

// Mock sharp
jest.mock('sharp', () => {
  const mSharp = jest.fn().mockReturnValue({
    metadata: jest.fn().mockResolvedValue({ width: 100, height: 100 }),
  });
  return mSharp;
});

describe('UploadService', () => {
  let service: UploadService;
  let supabaseService: any;
  let mockStorage: any;

  beforeEach(async () => {
    jest.clearAllMocks();
    mockStorage = {
      from: jest.fn().mockReturnThis(),
      upload: jest.fn().mockResolvedValue({ error: null }),
      getPublicUrl: jest.fn().mockReturnValue({ data: { publicUrl: 'http://cdn.com/file.jpg' } }),
    };

    supabaseService = {
      getAdminClient: jest.fn().mockReturnValue({
        storage: mockStorage,
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [UploadService, { provide: SupabaseService, useValue: supabaseService }],
    }).compile();

    service = module.get<UploadService>(UploadService);
  });

  const mockFile = (mimetype = 'image/jpeg', name = 'test.jpg'): Express.Multer.File => ({
    originalname: name,
    mimetype,
    buffer: Buffer.from('fake-data'),
    size: 100,
    fieldname: 'file',
    encoding: '7bit',
    destination: '',
    filename: '',
    path: '',
    stream: null as any,
  });

  describe('uploadClientFile()', () => {
    it('should upload valid image', async () => {
      const res = await service.uploadClientFile(mockFile());
      expect(res.url).toBe('http://cdn.com/file.jpg');
    });

    it('should throw InternalServerErrorException if upload fails', async () => {
      mockStorage.upload.mockResolvedValueOnce({ error: { message: 'Upload Fail' } });
      await expect(service.uploadClientFile(mockFile())).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('uploadBudgetFile()', () => {
    it('should upload budget file successfully', async () => {
      const res = await service.uploadBudgetFile(mockFile());
      expect(mockStorage.from).toHaveBeenCalledWith('budgets');
      expect(res.url).toBe('http://cdn.com/file.jpg');
    });

    it('should throw InternalServerErrorException if upload fails', async () => {
      mockStorage.upload.mockResolvedValueOnce({ error: { message: 'Upload Fail' } });
      await expect(service.uploadBudgetFile(mockFile())).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('uploadGuestFile()', () => {
    it('should upload guest file successfully', async () => {
      const res = await service.uploadGuestFile(mockFile());
      expect(mockStorage.from).toHaveBeenCalledWith('client-designs');
      expect(res.url).toBe('http://cdn.com/file.jpg');
    });

    it('should throw InternalServerErrorException if upload fails', async () => {
      mockStorage.upload.mockResolvedValueOnce({ error: { message: 'Upload Fail' } });
      await expect(service.uploadGuestFile(mockFile())).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('validateImageBuffer', () => {
    it('should throw BadRequestException if sharp fails', async () => {
      (sharp as unknown as jest.Mock).mockImplementationOnce(() => ({
        metadata: jest.fn().mockRejectedValue(new Error('Invalid image')),
      }));
      const loggerSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      await expect(service.uploadClientFile(mockFile())).rejects.toThrow(BadRequestException);
      loggerSpy.mockRestore();
    });
  });

  describe('validateExtension', () => {
    it('should throw BadRequestException for mismatching mime/ext', async () => {
      await expect(service.uploadClientFile(mockFile('image/png', 'test.jpg'))).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException for unknown mime', async () => {
      await expect(
        service.uploadClientFile(mockFile('application/pdf', 'test.pdf')),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('uploadNoteImage()', () => {
    it('should upload note image successfully', async () => {
      const res = await service.uploadNoteImage(mockFile());
      expect(mockStorage.from).toHaveBeenCalledWith('marta-assets');
      expect(res.url).toBe('http://cdn.com/file.jpg');
    });

    it('should throw InternalServerErrorException if upload fails', async () => {
      mockStorage.upload.mockResolvedValueOnce({ error: { message: 'Upload Fail' } });
      await expect(service.uploadNoteImage(mockFile())).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('uploadReviewPhotos()', () => {
    it('should upload multiple review photos successfully', async () => {
      const files = [mockFile(), mockFile()];
      const res = await service.uploadReviewPhotos(files);
      expect(res.length).toBe(2);
      expect(mockStorage.from).toHaveBeenCalledWith('review-photos');
    });

    it('should skip null/undefined files in batch', async () => {
      const files = [mockFile(), null as any];
      const res = await service.uploadReviewPhotos(files);
      expect(res.length).toBe(1);
    });

    it('should throw InternalServerErrorException if one upload fails', async () => {
      mockStorage.upload.mockResolvedValueOnce({ error: { message: 'Upload Fail' } });
      const files = [mockFile()];
      await expect(service.uploadReviewPhotos(files)).rejects.toThrow(InternalServerErrorException);
    });
  });
});
