import {
  IsString,
  IsOptional,
  IsEmail,
  IsBoolean,
  IsUUID,
  IsInt,
  IsNumber,
  IsIn,
  Min,
} from 'class-validator';

export class UpdateWorkEntryDto {
  @IsOptional()
  @IsString()
  client_name?: string;

  @IsOptional()
  @IsEmail()
  client_email?: string;

  @IsOptional()
  @IsString()
  client_phone?: string;

  @IsOptional()
  @IsBoolean()
  is_registered?: boolean;

  @IsOptional()
  @IsUUID()
  registered_user_id?: string;

  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  materials_needed?: string;

  @IsOptional()
  @IsBoolean()
  materials_arrived?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  materials_cost?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  total_price?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  amount_paid?: number;

  @IsOptional()
  @IsBoolean()
  is_paid?: boolean;

  @IsOptional()
  @IsString()
  payment_method?: string;

  @IsOptional()
  @IsString()
  payment_date?: string;

  @IsOptional()
  @IsString()
  delivery_method?: string;

  @IsOptional()
  @IsString()
  delivery_date?: string;

  @IsOptional()
  @IsString()
  tracking_number?: string;

  @IsOptional()
  @IsBoolean()
  is_delivered?: boolean;

  @IsOptional()
  @IsIn(['low', 'normal', 'high', 'urgent'])
  priority?: string;

  @IsOptional()
  @IsIn([
    'pending',
    'in_progress',
    'waiting_materials',
    'production',
    'ready',
    'delivered',
    'cancelled',
  ])
  status?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsBoolean()
  is_completed?: boolean;
}

export class UpdateWorkEntryItemDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  quantity_completed?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  quantity_ordered?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  unit_price?: number;

  @IsOptional()
  @IsString()
  customization?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
