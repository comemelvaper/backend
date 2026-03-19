import { Injectable, Logger } from '@nestjs/common';
import { ProductsService } from './products.service';
import type { Product } from './entities/product.entity';

/**
 * @class ProductsFacade
 * @description Orquestador que desacopla el controlador de la lógica interna.
 * Sigue el principio de Single Responsibility (SOLID).
 */
@Injectable()
export class ProductsFacade {
  private readonly logger = new Logger(ProductsFacade.name);

  constructor(private readonly productsService: ProductsService) {}

  /**
   * Obtiene todos los productos auditando la respuesta.
   */
  async getAllProducts(): Promise<Product[]> {
    this.logger.log('Fetching all products via Facade');
    return this.productsService.findAll();
  }

  /**
   * Obtiene un producto por ID con manejo de excepciones de negocio.
   */
  async getProductById(id: string): Promise<Product> {
    this.logger.log(`Fetching product ${id} via Facade`);
    return this.productsService.findOne(id);
  }
}
