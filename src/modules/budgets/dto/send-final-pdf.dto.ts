import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsEmail,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,

  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

/**
 * Item del presupuesto — el front envía el PVP total ya calculado por unidad
 * (base + folios + tintas + máquinas + etc.). El backend solo multiplica por
 * `units` para el importe mostrado.
 */
export class SendFinalPdfItemDto {
  @ApiProperty({ description: 'ID local del item dentro del presupuesto' })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  id: string;

  @ApiProperty({ description: 'UUID del producto de referencia' })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  productId: string;

  @ApiProperty({ description: 'Snapshot del nombre del producto para el PDF' })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  productName: string;

  @ApiProperty({ description: 'Unidades solicitadas (entero positivo)' })
  @IsInt()
  @Min(1)
  @Max(100_000)
  units: number;

  @ApiProperty({
    description: 'PVP por unidad ya calculado con extras (folios, tintas, máquinas, etc.)',
  })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1_000_000)
  pvp: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  pvpUnidadBase?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  pvpFolios?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  pvpTintas?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  pvpMaquinas?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsObject()
  pvpMaterials?: Record<string, number>;

}

export class SendFinalPdfProposedDetailsDto {
  @ApiProperty({ type: [SendFinalPdfItemDto] })
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => SendFinalPdfItemDto)
  items: SendFinalPdfItemDto[];

  @ApiProperty({ description: 'Porcentaje 0-100' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  discountPercent: number;

  @ApiProperty({ description: 'Precio total de diseño (EUR)' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1_000_000)
  pvpDiseno: number;

  @ApiProperty({ description: 'Precio total de mano de obra (EUR)' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1_000_000)
  pvpManoObra: number;

  @ApiProperty({ description: 'Subtotal bruto (items + diseño + mano de obra)' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(10_000_000)
  pvpBruto: number;

  @ApiProperty({ description: 'Total con descuento aplicado' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(10_000_000)
  pvpConDescuento: number;
}

/**
 * Body para POST /budgets/:id/send-final-pdf.
 * El PDF ahora lo genera el backend con Puppeteer — nada de subir blobs desde
 * el front. El endpoint recibe los datos estructurados, renderiza el HTML,
 * genera el PDF, lo sube a Supabase Storage y lo manda por email.
 */
export class SendFinalPdfDto {
  @ApiProperty({ description: 'Precio final facturable (EUR, 2 decimales)' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(10_000_000)
  finalPrice: number;

  @ApiProperty({ required: false, description: 'Notas del admin para el PDF' })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  adminNotes?: string;

  @ApiProperty({ type: SendFinalPdfProposedDetailsDto })
  @ValidateNested()
  @Type(() => SendFinalPdfProposedDetailsDto)
  proposedDetails: SendFinalPdfProposedDetailsDto;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  clientName: string;

  @ApiProperty()
  @IsEmail()
  @MaxLength(320)
  clientEmail: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  clientPhone?: string;

  @ApiProperty({
    required: false,
    description: 'UUID del presupuesto (validado también vía ParseUUIDPipe)',
  })
  @IsOptional()
  @IsUUID()
  budgetId?: string;
}
