import { IsString, IsOptional, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateCampaignDto {
  @ApiProperty({ description: 'Asunto del email' })
  @IsString()
  @MaxLength(200)
  subject!: string;

  @ApiProperty({ description: 'Contenido HTML del email' })
  @IsString()
  htmlContent!: string;

  @ApiPropertyOptional({
    description: 'Firma HTML del email (se añade al final)',
  })
  @IsOptional()
  @IsString()
  signature?: string;

  @ApiPropertyOptional({ description: 'Contenido en texto plano (fallback)' })
  @IsOptional()
  @IsString()
  plainText?: string;
}

export class UpdateCampaignDto {
  @ApiPropertyOptional({ description: 'Asunto del email' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  subject?: string;

  @ApiPropertyOptional({ description: 'Contenido HTML del email' })
  @IsOptional()
  @IsString()
  htmlContent?: string;

  @ApiPropertyOptional({
    description: 'Firma HTML del email (se añade al final)',
  })
  @IsOptional()
  @IsString()
  signature?: string;

  @ApiPropertyOptional({ description: 'Contenido en texto plano (fallback)' })
  @IsOptional()
  @IsString()
  plainText?: string;
}
