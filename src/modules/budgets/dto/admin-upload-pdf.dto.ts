import { IsNumberString, IsOptional, IsString } from 'class-validator';

/**
 * DTO for POST /budgets/:id/admin-upload-pdf (multipart/form-data).
 * All fields arrive as strings; numeric and JSON fields are parsed in the service.
 */
export class AdminUploadPdfDto {
  @IsNumberString()
  finalPrice: string;

  @IsOptional()
  @IsString()
  adminNotes?: string;

  /**
   * JSON stringified `{ items: BudgetItem[], discount?: number, totalPrice?: number }`.
   * Parsed in the service.
   */
  @IsOptional()
  @IsString()
  proposedDetails?: string;

  @IsOptional()
  @IsString()
  clientName?: string;

  @IsOptional()
  @IsString()
  clientEmail?: string;

  @IsOptional()
  @IsString()
  clientPhone?: string;
}
