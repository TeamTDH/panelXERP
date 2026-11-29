import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import { IsDateOnly } from '@shared/validators/is-date-only.validator';

import { MILESTONE_NAME_MAX } from '@plugins/accounting/receivable/constants/receivable.constant';

/** A JSON `null` means "not sent", so create and PATCH treat it like an absent field. */
const nullAsAbsent = ({ value }: { value: unknown }) =>
  value === null ? undefined : value;

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Percent and amount are mutually exclusive on create (exactly one); the service checks it. */
export class CreatePaymentMilestoneDto {
  @ApiProperty({ maxLength: MILESTONE_NAME_MAX })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Name must not be empty.' })
  @MaxLength(MILESTONE_NAME_MAX, {
    message: `Name must not exceed ${MILESTONE_NAME_MAX} characters.`,
  })
  name: string;

  @ApiPropertyOptional({
    description:
      'Share of the order total, up to 2 decimals; send this or amount',
    example: 30,
  })
  @IsOptional()
  @Transform(nullAsAbsent)
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(100)
  percent?: number;

  @ApiPropertyOptional({
    description: 'Whole dong; send this or percent',
    example: 300000,
  })
  @IsOptional()
  @Transform(nullAsAbsent)
  @IsInt()
  @Min(1)
  amount?: number;

  @ApiProperty({ example: '2026-12-31', description: 'No lower bound' })
  @IsDateOnly()
  dueDate: string;
}

/** The given fields change; percent and amount are not both allowed. */
export class UpdatePaymentMilestoneDto extends PartialType(
  CreatePaymentMilestoneDto,
) {}
