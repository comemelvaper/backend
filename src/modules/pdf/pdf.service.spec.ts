import { Test, TestingModule } from '@nestjs/testing';
import { PdfService } from './pdf.service';
import { PuppeteerBrowserPoolService } from './services/puppeteer-browser-pool.service';
import { InternalServerErrorException } from '@nestjs/common';

describe('PdfService', () => {
  let service: PdfService;
  let browserPool: any;

  beforeEach(async () => {
    browserPool = {
      acquirePage: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [PdfService, { provide: PuppeteerBrowserPoolService, useValue: browserPool }],
    }).compile();

    service = module.get<PdfService>(PdfService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('generateBudgetRequestPdf', () => {
    it('should generate a PDF buffer', async () => {
      const data = {
        clientName: 'Test',
        clientEmail: 'test@test.com',
        items: ['Item 1'],
        referenceNumber: 'REF123',
        date: '2024-01-01',
      };
      const buffer = await service.generateBudgetRequestPdf(data);
      expect(Buffer.isBuffer(buffer)).toBe(true);
      expect(buffer.length).toBeGreaterThan(0);
    });

    it('should generate a PDF buffer with design notes', async () => {
      const data = {
        clientName: 'Test',
        clientEmail: 'test@test.com',
        items: ['Item 1'],
        designNotes: 'Note',
        referenceNumber: 'REF123',
        date: '2024-01-01',
      };
      const buffer = await service.generateBudgetRequestPdf(data);
      expect(Buffer.isBuffer(buffer)).toBe(true);
    });
  });

  describe('generateBudgetResponsePdf', () => {
    it('should generate a PDF buffer with items and discount', async () => {
      const data = {
        clientName: 'Test',
        clientEmail: 'test@test.com',
        clientPhone: '123456789',
        referenceNumber: 'REF123',
        items: [{ name: 'Item', qty: 2, unitPrice: 10, customization: 'None' }],
        discount: 5,
        discountType: 'percent' as const,
        totalPrice: 19,
        adminNotes: 'Notes',
        date: '2024-01-01',
      };
      const buffer = await service.generateBudgetResponsePdf(data);
      expect(Buffer.isBuffer(buffer)).toBe(true);
    });

    it('should handle fixed discount', async () => {
      const data = {
        clientName: 'Test',
        referenceNumber: 'REF123',
        items: [{ name: 'Item', qty: 2, unitPrice: 10 }],
        discount: 5,
        discountType: 'fixed' as const,
        totalPrice: 15,
        date: '2024-01-01',
      };
      const buffer = await service.generateBudgetResponsePdf(data);
      expect(Buffer.isBuffer(buffer)).toBe(true);
    });
  });

  describe('generateOrderSummaryPdf', () => {
    it('should generate a PDF buffer', async () => {
      const data = {
        clientName: 'Test',
        clientEmail: 'test@test.com',
        orderNumber: 'ORD123',
        items: [
          { name: 'Item 1', qty: 1, unitPrice: 10, imageUrl: 'http://img.png' },
          { name: 'Item 2', qty: 1, unitPrice: 20 },
        ],
        totalAmount: 30,
        shippingAddress: 'Address',
        customerNotes: 'Notes',
        date: '2024-01-01',
      };
      const buffer = await service.generateOrderSummaryPdf(data);
      expect(Buffer.isBuffer(buffer)).toBe(true);
    });
  });

  describe('generateBudgetPreviewPdf', () => {
    let mockPage: any;

    beforeEach(() => {
      mockPage = {
        setViewport: jest.fn(),
        setContent: jest.fn(),
        evaluateHandle: jest.fn().mockResolvedValue({}),
        pdf: jest.fn().mockResolvedValue(new Uint8Array([1, 2, 3])),
        close: jest.fn(),
      };
      browserPool.acquirePage.mockResolvedValue(mockPage);
    });

    it('should render PDF via Puppeteer', async () => {
      const data = {
        items: [],
        totalPrice: 0,
        referenceNumber: 'REF',
        date: '2024-01-01',
      } as any;
      const buffer = await service.generateBudgetPreviewPdf(data);
      expect(Buffer.isBuffer(buffer)).toBe(true);
      expect(mockPage.pdf).toHaveBeenCalled();
    });

    it('should throw InternalServerErrorException if setContent fails', async () => {
      mockPage.setContent.mockRejectedValue(new Error('Puppeteer error'));
      await expect(service.generateBudgetPreviewPdf({ items: [] } as any)).rejects.toThrow(
        InternalServerErrorException,
      );
    });

    it('should throw InternalServerErrorException if pdf generation fails', async () => {
      mockPage.pdf.mockRejectedValue(new Error('PDF error'));
      await expect(service.generateBudgetPreviewPdf({ items: [] } as any)).rejects.toThrow(
        InternalServerErrorException,
      );
    });

    it('should warn if page close fails', async () => {
      mockPage.close.mockRejectedValue(new Error('Close fail'));
      const data = {
        items: [],
        totalPrice: 0,
        referenceNumber: 'REF',
        date: '2024-01-01',
      } as any;
      const buffer = await service.generateBudgetPreviewPdf(data);
      expect(Buffer.isBuffer(buffer)).toBe(true);
      expect(mockPage.close).toHaveBeenCalled();
    });
  });
});
