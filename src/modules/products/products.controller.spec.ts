import { Test, TestingModule } from '@nestjs/testing';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { AuthService } from '../auth/auth.service';
import { SupabaseService } from '../../common/supabase/supabase.service';
import type { DbProduct } from '../../common/interfaces/database.interfaces';
import type { CreateProductDto } from './dto/create-product.dto';
import type { UpdateProductDto } from './dto/update-product.dto';

describe('ProductsController', () => {
  let controller: ProductsController;
  let module: TestingModule;

  const mockProduct: DbProduct = {
    id: '1',
    name: 'Taza Personalizada',
    slug: 'taza-personalizada',
    description: 'Taza con diseño custom',
    price: 15,
    category: 'tazas',
    images: ['https://example.com/taza.jpg'],
    stock: 100,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  } as DbProduct;

  const mockProductsService = {
    findAllPaginated: jest.fn(),
    findAll: jest.fn(),
    findOne: jest.fn(),
    findBySlug: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
  };

  const mockAuthService = {
    validateSession: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    module = await Test.createTestingModule({
      controllers: [ProductsController],
      providers: [
        { provide: ProductsService, useValue: mockProductsService },
        { provide: AuthService, useValue: mockAuthService },
        { provide: SupabaseService, useValue: { client: null, admin: null } },
      ],
    }).compile();

    controller = module.get<ProductsController>(ProductsController);
  });

  afterEach(async () => {
    await module.close();
  });

  it('deberia estar definido', () => {
    expect(controller).toBeDefined();
  });

  // ─── findAllPaginated ────────────────────────────────────────────────────

  describe('findAllPaginated()', () => {
    it('deberia devolver productos paginados', async () => {
      mockProductsService.findAllPaginated.mockResolvedValue({
        data: [mockProduct],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      });

      const mockReq = { cookies: {}, headers: {} } as unknown;
      const result = await controller.findAllPaginated({ page: 1, limit: 20 }, mockReq);

      expect(result.data).toHaveLength(1);
      expect(result.meta.total).toBe(1);
      expect(mockProductsService.findAllPaginated).toHaveBeenCalledWith(
        { page: 1, limit: 20 },
        { bypassCache: false }
      );
    });

    it('deberia manejar filtros de categoria y busqueda', async () => {
      mockProductsService.findAllPaginated.mockResolvedValue({
        data: [],
        meta: { page: 1, limit: 10, total: 0, totalPages: 0 },
      });

      const mockReq = { cookies: {}, headers: {} } as unknown;
      await controller.findAllPaginated(
        { page: 1, limit: 10, category: 'tazas', search: 'personalizada' },
        mockReq
      );

      expect(mockProductsService.findAllPaginated).toHaveBeenCalledWith(
        { page: 1, limit: 10, category: 'tazas', search: 'personalizada' },
        { bypassCache: false }
      );
    });
  });

  // ─── findOne ─────────────────────────────────────────────────────────────

  describe('findOne()', () => {
    it('deberia devolver un producto por ID', async () => {
      mockProductsService.findOne.mockResolvedValue(mockProduct);

      const result = await controller.findOne('1');

      expect(result).toBeDefined();
      expect(result.id).toBe('1');
      expect(result.name).toBe('Taza Personalizada');
    });
  });

  // ─── findBySlug ──────────────────────────────────────────────────────────

  describe('findBySlug()', () => {
    it('deberia devolver un producto por slug', async () => {
      mockProductsService.findBySlug.mockResolvedValue(mockProduct);

      const result = await controller.findBySlug('taza-personalizada');

      expect(result.slug).toBe('taza-personalizada');
      expect(mockProductsService.findBySlug).toHaveBeenCalledWith(
        'taza-personalizada',
      );
    });
  });

  // ─── create ──────────────────────────────────────────────────────────────

  describe('create()', () => {
    it('deberia crear un producto y devolver mensaje de exito', async () => {
      const newProduct = {
        ...mockProduct,
        id: '2',
        name: 'Camiseta Custom',
        slug: 'camiseta-custom',
      };
      mockProductsService.create.mockResolvedValue(newProduct);

      const result = await controller.create({
        name: 'Camiseta Custom',
        price: 25,
      } as unknown as CreateProductDto);

      expect(result.message).toBe('Producto creado correctamente');
      expect(result.name).toBe('Camiseta Custom');
    });
  });

  // ─── update ──────────────────────────────────────────────────────────────

  describe('update()', () => {
    it('deberia actualizar un producto via PUT', async () => {
      const updated = { ...mockProduct, price: 20 };
      mockProductsService.update.mockResolvedValue(updated);

      const result = await controller.update('1', {
        price: 20,
      } as unknown as UpdateProductDto);

      expect(result.message).toBe('Producto actualizado');
      expect(mockProductsService.update).toHaveBeenCalledWith('1', {
        price: 20,
      });
    });
  });

  // ─── partialUpdate ──────────────────────────────────────────────────────

  describe('partialUpdate()', () => {
    it('deberia actualizar un producto via PATCH', async () => {
      const updated = { ...mockProduct, stock: 50 };
      mockProductsService.update.mockResolvedValue(updated);

      const result = await controller.partialUpdate('1', {
        stock: 50,
      } as unknown as UpdateProductDto);

      expect(result.message).toBe('Producto actualizado');
    });
  });

  // ─── remove ──────────────────────────────────────────────────────────────

  describe('remove()', () => {
    it('deberia eliminar un producto y devolver mensaje', async () => {
      mockProductsService.remove.mockResolvedValue(undefined);

      const result = await controller.remove('1');

      expect(result.message).toBe('Producto eliminado');
      expect(mockProductsService.remove).toHaveBeenCalledWith('1');
    });
  });
});
