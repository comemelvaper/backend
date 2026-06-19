import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ProductsService } from './products.service';
import type { Product } from './entities/product.entity';

/**
 * @class ProductsFacade
 * @description Orquestador que desacopla el controlador de la lógica interna.
 * Sigue el principio de Single Responsibility (SOLID).
 */
@Injectable()
export class ProductsFacade {
  constructor(
    @InjectPinoLogger(ProductsFacade.name)
    private readonly logger: PinoLogger,
    private readonly productsService: ProductsService,
  ) {}

  /**
   * Obtiene todos los productos auditando la respuesta.
   */
  async getAllProducts(): Promise<Product[]> {
    this.logger.info('Fetching all products via Facade');
    return this.productsService.findAll();
  }

  /**
   * Obtiene un producto por ID con manejo de excepciones de negocio.
   */
  async getProductById(id: string): Promise<Product> {
    this.logger.info(`Fetching product ${id} via Facade`);
    return this.productsService.findOne(id);
  }
}
