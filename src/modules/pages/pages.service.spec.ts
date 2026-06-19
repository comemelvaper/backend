import { Test, TestingModule } from '@nestjs/testing';
import { PagesService } from './pages.service';
import { SiteConfigService } from '../site-config/site-config.service';
import { CategoriesService } from '../categories/categories.service';
import { ProductsService } from '../products/products.service';

describe('PagesService', () => {
  let service: PagesService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PagesService,
        {
          provide: SiteConfigService,
          useValue: {
            getAllConfig: jest.fn().mockResolvedValue([]),
          },
        },
        {
          provide: CategoriesService,
          useValue: {
            findAll: jest.fn().mockResolvedValue([]),
          },
        },
        {
          provide: ProductsService,
          useValue: {
            getFeatured: jest.fn().mockResolvedValue([]),
            getBestsellers: jest.fn().mockResolvedValue([]),
          },
        },
      ],
    }).compile();

    service = module.get<PagesService>(PagesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
