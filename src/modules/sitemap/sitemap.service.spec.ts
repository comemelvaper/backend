import { Test, TestingModule } from '@nestjs/testing';
import { SitemapService } from './sitemap.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import { InternalServerErrorException } from '@nestjs/common';

describe('SitemapService', () => {
  let service: SitemapService;
  let mockClient: any;

  beforeEach(async () => {
    mockClient = {
      from: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      not: jest.fn().mockReturnThis(),
      then: jest.fn((resolve) => resolve({ data: [], error: null })),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SitemapService,
        {
          provide: SupabaseService,
          useValue: { getAdminClient: () => mockClient },
        },
      ],
    }).compile();

    service = module.get<SitemapService>(SitemapService);
  });

  it('should generate a valid XML sitemap', async () => {
    // Mock categories
    mockClient.then
      .mockImplementationOnce((resolve) =>
        resolve({ data: [{ slug: 'cat1', updated_at: '2024-01-01T10:00:00Z' }], error: null }),
      )
      // Mock products
      .mockImplementationOnce((resolve) =>
        resolve({ data: [{ slug: 'prod1', category: 'cat1', updated_at: null }], error: null }),
      )
      // Mock blog posts
      .mockImplementationOnce((resolve) =>
        resolve({ data: [{ slug: 'post1', updated_at: '2024-01-02T10:00:00Z' }], error: null }),
      );

    const xml = await service.generate();
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<loc>https://www.martasubliarte.com/</loc>');
    expect(xml).toContain('<loc>https://www.martasubliarte.com/categoria/cat1</loc>');
    expect(xml).toContain(
      '<loc>https://www.martasubliarte.com/categoria/cat1/producto/prod1</loc>',
    );
    expect(xml).toContain('<loc>https://www.martasubliarte.com/blog/post1</loc>');
  });

  it('should handle category fetch error', async () => {
    mockClient.then.mockImplementationOnce((resolve) =>
      resolve({ data: null, error: { message: 'Error' } }),
    );
    await expect(service.generate()).rejects.toThrow(InternalServerErrorException);
  });

  it('should handle product fetch error', async () => {
    mockClient.then
      .mockImplementationOnce((resolve) => resolve({ data: [], error: null }))
      .mockImplementationOnce((resolve) => resolve({ data: null, error: { message: 'Error' } }));
    await expect(service.generate()).rejects.toThrow(InternalServerErrorException);
  });

  it('should handle blog fetch error gracefully (return empty)', async () => {
    mockClient.then
      .mockImplementationOnce((resolve) => resolve({ data: [], error: null }))
      .mockImplementationOnce((resolve) => resolve({ data: [], error: null }))
      .mockImplementationOnce((resolve) => resolve({ data: null, error: { message: 'Error' } }));

    const xml = await service.generate();
    expect(xml).toContain('<urlset');
    // static urls should still be there
    expect(xml).toContain('<loc>https://www.martasubliarte.com/</loc>');
  });
});
