import { Test, TestingModule } from '@nestjs/testing';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { SupabaseAuthGuard, AdminGuard } from '../auth/guards/auth.guard';
import { PublicCacheControlInterceptor } from '../../common/interceptors/cache-control.interceptor';
import { ExecutionContext } from '@nestjs/common';

describe('ProductsController', () => {
  let controller: ProductsController;
  let service: ProductsService;

  const mockProduct = {
    id: 'uuid-1',
    name: 'Test Product',
    slug: 'test-product',
    price: 10,
    description: 'Test Description',
    images: [],
    category_id: 'cat-1',
    is_active: true,
    is_bestseller: false,
    created_at: new Date().toISOString(),
  };

  const mockProductsService = {
    findAllPaginated: jest.fn(),
    getBestsellers: jest.fn(),
    findOne: jest.fn(),
    findBySlug: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    setBestseller: jest.fn(),
    remove: jest.fn(),
  };

  const mockGuard = {
    canActivate: (context: ExecutionContext) => true,
  };

  const mockInterceptor = {
    intercept: (context: ExecutionContext, next: any) => next.handle(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ProductsController],
      providers: [
        {
          provide: ProductsService,
          useValue: mockProductsService,
        },
      ],
    })
      .overrideGuard(SupabaseAuthGuard)
      .useValue(mockGuard)
      .overrideGuard(AdminGuard)
      .useValue(mockGuard)
      .overrideInterceptor(PublicCacheControlInterceptor)
      .useValue(mockInterceptor)
      .compile();

    controller = module.get<ProductsController>(ProductsController);
    service = module.get<ProductsService>(ProductsService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('findAllPaginated', () => {
    it('should return paginated products', async () => {
      const mockResult = {
        data: [mockProduct],
        meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
      };
      mockProductsService.findAllPaginated.mockResolvedValue(mockResult);

      const result = await controller.findAllPaginated({}, { cookies: {}, headers: {} } as any);

      expect(service.findAllPaginated).toHaveBeenCalledWith({}, { bypassCache: false });
      expect(result.data).toBeDefined();
      expect(result.data[0].id).toBe(mockProduct.id);
    });

    it('should bypass cache if authenticated via session cookie', async () => {
      mockProductsService.findAllPaginated.mockResolvedValue({ data: [], meta: {} });
      await controller.findAllPaginated({}, {
        cookies: { marta_session: 'token' },
        headers: {},
      } as any);
      expect(service.findAllPaginated).toHaveBeenCalledWith({}, { bypassCache: true });
    });

    it('should bypass cache if authenticated via auth header', async () => {
      mockProductsService.findAllPaginated.mockResolvedValue({ data: [], meta: {} });
      await controller.findAllPaginated({}, {
        cookies: {},
        headers: { authorization: 'Bearer token' },
      } as any);
      expect(service.findAllPaginated).toHaveBeenCalledWith({}, { bypassCache: true });
    });
  });

  describe('getBestsellers', () => {
    it('should return bestsellers with default limit', async () => {
      mockProductsService.getBestsellers.mockResolvedValue([mockProduct]);
      const result = await controller.getBestsellers();
      expect(service.getBestsellers).toHaveBeenCalledWith(6);
      expect(result.length).toBe(1);
    });

    it('should return bestsellers with custom limit', async () => {
      mockProductsService.getBestsellers.mockResolvedValue([mockProduct]);
      await controller.getBestsellers('10');
      expect(service.getBestsellers).toHaveBeenCalledWith(10);
    });
  });

  describe('findOne', () => {
    it('should return a single product', async () => {
      mockProductsService.findOne.mockResolvedValue(mockProduct);
      const result = await controller.findOne('uuid-1');
      expect(service.findOne).toHaveBeenCalledWith('uuid-1');
      expect(result.id).toBe(mockProduct.id);
    });
  });

  describe('findBySlug', () => {
    it('should return a product by slug', async () => {
      mockProductsService.findBySlug.mockResolvedValue(mockProduct);
      const result = await controller.findBySlug('test-product');
      expect(service.findBySlug).toHaveBeenCalledWith('test-product');
      expect(result.slug).toBe(mockProduct.slug);
    });
  });

  describe('create', () => {
    it('should create a product', async () => {
      const dto = { name: 'New' } as any;
      mockProductsService.create.mockResolvedValue({ ...mockProduct, ...dto });
      const result = await controller.create(dto);
      expect(service.create).toHaveBeenCalledWith(dto);
      expect(result.message).toBe('Producto creado correctamente');
    });
  });

  describe('update', () => {
    it('should update a product (PUT)', async () => {
      const dto = { name: 'Updated' } as any;
      mockProductsService.update.mockResolvedValue({ ...mockProduct, ...dto });
      const result = await controller.update('uuid-1', dto);
      expect(service.update).toHaveBeenCalledWith('uuid-1', dto);
      expect(result.message).toBe('Producto actualizado');
    });

    it('should update a product (PATCH)', async () => {
      const dto = { name: 'Updated Patch' } as any;
      mockProductsService.update.mockResolvedValue({ ...mockProduct, ...dto });
      const result = await controller.partialUpdate('uuid-1', dto);
      expect(service.update).toHaveBeenCalledWith('uuid-1', dto);
      expect(result.message).toBe('Producto actualizado');
    });
  });

  describe('setBestseller', () => {
    it('should mark as bestseller', async () => {
      mockProductsService.setBestseller.mockResolvedValue({ ...mockProduct, is_bestseller: true });
      const result = await controller.setBestseller('uuid-1', true);
      expect(service.setBestseller).toHaveBeenCalledWith('uuid-1', true);
      expect(result.message).toBe('Producto marcado como bestseller');
    });

    it('should unmark as bestseller', async () => {
      mockProductsService.setBestseller.mockResolvedValue({ ...mockProduct, is_bestseller: false });
      const result = await controller.setBestseller('uuid-1', false);
      expect(service.setBestseller).toHaveBeenCalledWith('uuid-1', false);
      expect(result.message).toBe('Producto desmarcado como bestseller');
    });
  });

  describe('remove', () => {
    it('should delete a product', async () => {
      mockProductsService.remove.mockResolvedValue(undefined);
      const result = await controller.remove('uuid-1');
      expect(service.remove).toHaveBeenCalledWith('uuid-1');
      expect(result.message).toBe('Producto eliminado');
    });
  });
});
