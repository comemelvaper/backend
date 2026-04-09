import { PartialType } from '@nestjs/swagger';
import { CreateCostProductDto } from './create-cost-product.dto';

export class UpdateCostProductDto extends PartialType(CreateCostProductDto) {}
