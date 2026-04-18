import { IsEnum, IsOptional, IsObject } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export type BudgetTransitionTarget =
  | 'reviewing'
  | 'prepared'
  | 'accepted'
  | 'rejected'
  | 'in_progress'
  | 'completed';

const TRANSITION_TARGETS: BudgetTransitionTarget[] = [
  'reviewing',
  'prepared',
  'accepted',
  'rejected',
  'in_progress',
  'completed',
];

export class BudgetTransitionDto {
  @ApiProperty({
    enum: TRANSITION_TARGETS,
    description: 'Estado destino de la transición (admin)',
  })
  @IsEnum(TRANSITION_TARGETS)
  to!: BudgetTransitionTarget;

  @ApiProperty({
    required: false,
    description: 'Metadata opcional (motivo, nota interna) — se persiste en audit log',
  })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}
