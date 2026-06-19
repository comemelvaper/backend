import { Test, TestingModule } from '@nestjs/testing';
import { InvoicesService } from './invoices.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { jsPDF } from 'jspdf';

// Mock jsPDF
jest.mock('jspdf', () => {
  return {
    jsPDF: jest.fn().mockImplementation(() => ({
      setFontSize: jest.fn().mockReturnThis(),
      setTextColor: jest.fn().mockReturnThis(),
      text: jest.fn().mockReturnThis(),
      rect: jest.fn().mockReturnThis(),
      line: jest.fn().mockReturnThis(),
      setFont: jest.fn().mockReturnThis(),
      output: jest.fn().mockReturnValue(new ArrayBuffer(8)),
    })),
  };
});

describe('InvoicesService', () => {
  let service: InvoicesService;
  let supabaseService: any;

  beforeEach(async () => {
    supabaseService = {
      getAdminClient: jest.fn().mockReturnValue({
        storage: {
          from: jest.fn().mockReturnThis(),
          upload: jest.fn().mockResolvedValue({ error: null }),
          getPublicUrl: jest
            .fn()
            .mockReturnValue({ data: { publicUrl: 'http://pdf.com/inv.pdf' } }),
        },
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [InvoicesService, { provide: SupabaseService, useValue: supabaseService }],
    }).compile();

    service = module.get<InvoicesService>(InvoicesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('generateAndUploadInvoice()', () => {
    it('should generate PDF and upload it to Supabase', async () => {
      const order = { id: 'o1', total_amount: 100 };
      const items = [{ name: 'P1', quantity: 1, price: 100, image: 'img.jpg' }];

      const url = await service.generateAndUploadInvoice(order, items);

      expect(url).toBe('http://pdf.com/inv.pdf');
      expect(supabaseService.getAdminClient).toHaveBeenCalled();
    });

    it('should generate invoice without images', async () => {
      const order = { id: 'o2', total_amount: 50 };
      const items = [{ name: 'P2', quantity: 1, price: 50 }];

      const url = await service.generateAndUploadInvoice(order, items);
      expect(url).toBe('http://pdf.com/inv.pdf');
    });

    it('should handle image loading errors gracefully', async () => {
      const order = { id: 'o3', total_amount: 50 };
      const items = [{ name: 'P3', quantity: 1, price: 50, image: 'bad.jpg' }];

      // Re-mock jsPDF for this test to throw on rect
      (jsPDF as unknown as jest.Mock).mockImplementationOnce(() => ({
        setFontSize: jest.fn().mockReturnThis(),
        setTextColor: jest.fn().mockReturnThis(),
        text: jest.fn().mockReturnThis(),
        rect: jest.fn().mockImplementation(() => {
          throw new Error('PDF Error');
        }),
        line: jest.fn().mockReturnThis(),
        setFont: jest.fn().mockReturnThis(),
        output: jest.fn().mockReturnValue(new ArrayBuffer(8)),
      }));

      const url = await service.generateAndUploadInvoice(order, items);
      expect(url).toBe('http://pdf.com/inv.pdf');
    });
  });
});
