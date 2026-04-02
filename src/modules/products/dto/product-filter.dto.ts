import { IsOptional, IsString, IsIn } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
// Fix path for CI/Railway
import { PaginationDto } from '../../../common/dto/pagination.dto';

export class ProductFilterDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Filtrar por categoría (slug)' })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({ description: 'Búsqueda por nombre o descripción' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: 'Filtrar por destinatario (tag)',
    example: 'para-ella',
  })
  @IsOptional()
  @IsString()
  recipient?: string;

  @ApiPropertyOptional({
    description: 'Filtrar por ocasión (tag)',
    example: 'cumpleanos',
  })
  @IsOptional()
  @IsString()
  occasion?: string;

  @ApiPropertyOptional({
    description: 'Filtrar por rango de precio',
    enum: ['0-30', '30-60', '60+'],
  })
  @IsOptional()
  @IsIn(['0-30', '30-60', '60+'])
  budget?: '0-30' | '30-60' | '60+';
}
