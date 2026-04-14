import { IsOptional, IsIn, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export class BudgetFilterDto extends PaginationDto {
  @ApiPropertyOptional({
    description: 'Filtrar por estado',
    enum: [
      'requested',
      'reviewing',
      'prepared',
      'accepted',
      'rejected',
      'in_progress',
      'completed',
    ],
  })
  @IsOptional()
  @IsIn([
    'requested',
    'reviewing',
    'prepared',
    'accepted',
    'rejected',
    'in_progress',
    'completed',
  ])
  status?: string;

  @ApiPropertyOptional({ description: 'Buscar por nombre o email del cliente' })
  @IsOptional()
  @IsString()
  search?: string;
}
