import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export const DUE_STATES = ['any', 'upcoming', 'overdue'] as const;
export const BALANCES = ['open', 'settled', 'any'] as const;
export const PLANNED = ['yes', 'no'] as const;

export type DueState = (typeof DUE_STATES)[number];
export type Balance = (typeof BALANCES)[number];
export type Planned = (typeof PLANNED)[number];

export const RECEIVABLE_PAGE_LIMIT_MAX = 100;
/** Far beyond any real list, and small enough that the row offset stays a valid integer. */
export const RECEIVABLE_PAGE_MAX = 1_000_000;
export const RECEIVABLE_PAGE_LIMIT_DEFAULT = 10;

/** The customer-debt list filter. Every value is checked: a bad one is a 400, never a default. */
export class ReceivableFilterDto {
  @ApiPropertyOptional({
    description:
      'Order code, customer or project; accents and case are ignored. An empty value means no search',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    enum: DUE_STATES,
    default: 'any',
    description:
      'Orders with a milestone still to collect: overdue (due before today) or upcoming (due today up to 3 days ahead)',
  })
  @IsOptional()
  @IsIn(DUE_STATES, { message: 'Unknown due state.' })
  dueState?: DueState;

  @ApiPropertyOptional({
    enum: BALANCES,
    default: 'open',
    description:
      'Open: something left to collect; settled: all of it collected',
  })
  @IsOptional()
  @IsIn(BALANCES, { message: 'Unknown balance filter.' })
  balance?: Balance;

  @ApiPropertyOptional({
    enum: PLANNED,
    default: 'yes',
    description:
      'yes: orders with a payment schedule; no: orders still to be scheduled (due state and balance do not apply)',
  })
  @IsOptional()
  @IsIn(PLANNED, { message: 'Unknown planned filter.' })
  planned?: Planned;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(RECEIVABLE_PAGE_MAX)
  page?: number;

  @ApiPropertyOptional({
    default: RECEIVABLE_PAGE_LIMIT_DEFAULT,
    maximum: RECEIVABLE_PAGE_LIMIT_MAX,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(RECEIVABLE_PAGE_LIMIT_MAX)
  limit?: number;
}
