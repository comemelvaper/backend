import { IsIn, IsString, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class BudgetRespondDto {
  @ApiProperty({
    description: 'Token de respuesta firmado del presupuesto (recibido por email)',
  })
  @IsString()
  @MinLength(32)
  token!: string;

  @ApiProperty({ enum: ['accept', 'reject'] })
  @IsIn(['accept', 'reject'])
  action!: 'accept' | 'reject';
}
