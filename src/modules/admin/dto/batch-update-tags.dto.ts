import {
  IsArray,
  IsIn,
  IsString,
  IsUUID,
  ArrayMaxSize,
  ArrayMinSize,
  MaxLength,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class BatchUpdateTagsDto {
  @ApiProperty({
    description: 'IDs de los productos a actualizar (máx. 100)',
    type: [String],
  })
  @IsArray()
  @ArrayMinSize(1, { message: 'Se requiere al menos un producto' })
  @ArrayMaxSize(100, {
    message: 'No se pueden actualizar más de 100 productos a la vez',
  })
  @IsUUID(4, { each: true, message: 'Cada productId debe ser un UUID válido' })
  productIds: string[];

  @ApiProperty({
    description: 'Tags a aplicar (máx. 20)',
    type: [String],
  })
  @IsArray()
  @ArrayMaxSize(20, { message: 'No se pueden pasar más de 20 tags a la vez' })
  @IsString({ each: true, message: 'Cada tag debe ser texto' })
  @MaxLength(50, {
    each: true,
    message: 'Cada tag no puede superar los 50 caracteres',
  })
  tags: string[];

  @ApiProperty({
    description: 'Modo de actualización: add | remove | replace',
    enum: ['add', 'remove', 'replace'],
  })
  @IsIn(['add', 'remove', 'replace'], {
    message: 'mode debe ser add, remove o replace',
  })
  mode: 'add' | 'remove' | 'replace';
}
