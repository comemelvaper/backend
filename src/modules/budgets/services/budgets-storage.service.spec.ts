import { Test, TestingModule } from '@nestjs/testing';
import { BudgetsStorageService } from './budgets-storage.service';
import { SupabaseService } from '../../../common/supabase/supabase.service';
import { PdfService } from '../../pdf/pdf.service';
import { InternalServerErrorException } from '@nestjs/common';

describe('BudgetsStorageService', () => {
  let service: BudgetsStorageService;
  let supabaseService: any;
  let pdfService: any;

  beforeEach(async () => {
    supabaseService = {
      getAdminClient: jest.fn(),
    };
    pdfService = {
      generateBudgetRequestPdf: jest.fn(),
      generateBudgetResponsePdf: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BudgetsStorageService,
        { provide: SupabaseService, useValue: supabaseService },
        { provide: PdfService, useValue: pdfService },
      ],
    }).compile();

    service = module.get<BudgetsStorageService>(BudgetsStorageService);
  });

  const setupStorageMock = (data: unknown, error: unknown = null) => {
    const storageChain = {
      from: jest.fn().mockReturnThis(),
      createSignedUrl: jest.fn().mockResolvedValue({ data, error }),
      upload: jest.fn().mockResolvedValue({ data, error }),
    };
    supabaseService.getAdminClient.mockReturnValue({ storage: storageChain });
    return storageChain;
  };

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('generateSignedUrl', () => {
    it('should return signed URL', async () => {
      setupStorageMock({ signedUrl: 'http://signed.url' });
      const result = await service.generateSignedUrl('path/to/file');
      expect(result).toBe('http://signed.url');
    });

    it('should throw InternalServerErrorException on error', async () => {
      setupStorageMock(null, { message: 'Signed URL failed' });
      await expect(service.generateSignedUrl('path/to/file')).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('getAdminPdfSignedUrl', () => {
    it('should call generateSignedUrl with 10 years expiry', async () => {
      const spy = jest.spyOn(service, 'generateSignedUrl').mockResolvedValue('http://admin.url');
      const result = await service.getAdminPdfSignedUrl('path/pdf');
      expect(result).toBe('http://admin.url');
      expect(spy).toHaveBeenCalledWith('path/pdf', 315360000);
    });
  });

  describe('uploadQuoteImages', () => {
    it('should upload images and return signed URLs', async () => {
      const mockFiles = [
        { originalname: 'test.png', buffer: Buffer.from('abc'), mimetype: 'image/png' } as any,
      ];
      setupStorageMock({ path: 'quote-images/test.png' });
      jest.spyOn(service, 'generateSignedUrl').mockResolvedValue('http://signed.image');

      const result = await service.uploadQuoteImages(mockFiles);
      expect(result).toEqual(['http://signed.image']);
    });

    it('should throw error if upload fails', async () => {
      const mockFiles = [{ originalname: 'test.png', buffer: Buffer.from('abc') } as any];
      setupStorageMock(null, { message: 'Upload fail' });
      await expect(service.uploadQuoteImages(mockFiles)).rejects.toThrow(
        InternalServerErrorException,
      );
    });

    it('should throw generic error if catch block is hit', async () => {
      const client = {
        storage: {
          from: () => {
            throw new Error('Crash');
          },
        },
      };
      supabaseService.getAdminClient.mockReturnValue(client);
      await expect(service.uploadQuoteImages([{ originalname: 't.png' } as any])).rejects.toThrow(
        'Error al subir las imágenes de referencia',
      );
    });
  });

  describe('uploadAdminPdf', () => {
    it('should upload admin PDF', async () => {
      setupStorageMock({ path: 'admin-uploads/1.pdf' });
      jest.spyOn(service, 'generateSignedUrl').mockResolvedValue('http://signed.pdf');
      const result = await service.uploadAdminPdf('1', Buffer.from('abc'));
      expect(result.signedUrl).toBe('http://signed.pdf');
    });

    it('should throw on upload error', async () => {
      setupStorageMock(null, { message: 'Fail' });
      await expect(service.uploadAdminPdf('1', Buffer.from('abc'))).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('generateRequestPdfBuffer', () => {
    it('should call pdfService with correct data', async () => {
      const mockProposal = {
        id: '12345678',
        profiles: { full_name: 'Juan', email: 'j@t.com' },
        title: 'Title',
        description: 'Desc',
      } as any;
      pdfService.generateBudgetRequestPdf.mockResolvedValue(new Uint8Array([1, 2, 3]));
      await service.generateRequestPdfBuffer(mockProposal);
      expect(pdfService.generateBudgetRequestPdf).toHaveBeenCalledWith(
        expect.objectContaining({
          clientName: 'Juan',
          clientEmail: 'j@t.com',
        }),
      );
    });

    it('should handle guest info in request PDF', async () => {
      const mockProposal = {
        id: '12345678',
        profiles: null,
        guest_name: 'Guest',
        guest_email: 'g@t.com',
        title: 'Title',
        description: 'Desc',
      } as any;
      pdfService.generateBudgetRequestPdf.mockResolvedValue(new Uint8Array([1, 2, 3]));
      await service.generateRequestPdfBuffer(mockProposal);
      expect(pdfService.generateBudgetRequestPdf).toHaveBeenCalledWith(
        expect.objectContaining({
          clientName: 'Guest',
          clientEmail: 'g@t.com',
        }),
      );
    });
  });

  describe('uploadRequestPdf', () => {
    it('should upload request PDF', async () => {
      setupStorageMock({ path: 'req.pdf' });
      jest.spyOn(service, 'generateSignedUrl').mockResolvedValue('http://signed.req');
      const result = await service.uploadRequestPdf('1', new Uint8Array([1]));
      expect(result.signedUrl).toBe('http://signed.req');
    });

    it('should throw on upload error', async () => {
      setupStorageMock(null, { message: 'Fail' });
      await expect(service.uploadRequestPdf('1', new Uint8Array([1]))).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('uploadFinalBudgetPdf', () => {
    it('should upload final budget PDF', async () => {
      setupStorageMock({ path: 'final.pdf' });
      jest.spyOn(service, 'generateSignedUrl').mockResolvedValue('http://signed.final');
      const result = await service.uploadFinalBudgetPdf('1', Buffer.from('abc'));
      expect(result.signedUrl).toBe('http://signed.final');
    });

    it('should throw on upload error', async () => {
      setupStorageMock(null, { message: 'Fail' });
      await expect(service.uploadFinalBudgetPdf('1', Buffer.from('abc'))).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('generateBudgetPdf', () => {
    const mockProposal = {
      id: '12345678',
      profiles: { full_name: 'Juan' },
    } as any;

    it('should generate and upload budget response PDF', async () => {
      const mockDetails = { items: [{ name: 'Item', units: 1, pvpUnidadBase: 10 }] } as any;

      pdfService.generateBudgetResponsePdf.mockResolvedValue(Buffer.from('pdf content'));
      setupStorageMock({ path: 'finalized/budget.pdf' });
      jest.spyOn(service, 'generateSignedUrl').mockResolvedValue('http://signed.url');

      const result = await service.generateBudgetPdf(mockProposal, mockDetails);
      expect(result.url).toBe('http://signed.url');
      expect(pdfService.generateBudgetResponsePdf).toHaveBeenCalled();
    });

    it('should throw if upload fails', async () => {
      pdfService.generateBudgetResponsePdf.mockResolvedValue(Buffer.from('pdf content'));
      setupStorageMock(null, { message: 'Upload fail' });
      await expect(service.generateBudgetPdf({ id: '1' } as any, {})).rejects.toThrow(
        InternalServerErrorException,
      );
    });

    it('should handle guest name fallback and legacy item structure', async () => {
      const guestProposal = {
        id: '12345678',
        profiles: null,
        guest_name: 'Guest User',
        guest_email: 'guest@t.com',
      };
      const legacyDetails = {
        items: [{ name: '', quantity: 2, unitPrice: 50 }],
        discountPercent: 10,
      };

      pdfService.generateBudgetResponsePdf.mockResolvedValue(Buffer.from('pdf content'));
      setupStorageMock({ path: 'finalized/budget.pdf' });
      jest.spyOn(service, 'generateSignedUrl').mockResolvedValue('http://signed.url');

      await service.generateBudgetPdf(guestProposal as any, legacyDetails as any);

      expect(pdfService.generateBudgetResponsePdf).toHaveBeenCalledWith(
        expect.objectContaining({
          clientName: 'Guest User',
          clientEmail: 'guest@t.com',
          items: [
            expect.objectContaining({
              name: 'Producto personalizado',
              qty: 2,
              unitPrice: 50,
            }),
          ],
          discountType: 'percent',
        }),
      );
    });
  });
});
