import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

import { IsDateOnly } from '@shared/validators/is-date-only.validator';

import {
  COLLECTION_NOTE_MAX,
  CollectionMethod,
  INVOICE_NO_MAX,
  VOID_REASON_MAX,
} from '@plugins/accounting/receivable/constants/receivable.constant';
import {
  nullAsAbsent,
  trim,
} from '@plugins/accounting/receivable/dto/dto-transforms';

export class CreateCustomerInvoiceDto {
  @ApiProperty({ maxLength: INVOICE_NO_MAX, example: 'INV-0001' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Invoice number must not be empty.' })
  @MaxLength(INVOICE_NO_MAX, {
    message: `Invoice number must not exceed ${INVOICE_NO_MAX} characters.`,
  })
  invoiceNo: string;

  @ApiProperty({ example: '2026-12-01', description: 'Not after today' })
  @IsDateOnly()
  invoiceDate: string;

  @ApiProperty({ example: 500000, description: 'Whole dong, at least 1' })
  @IsInt()
  @Min(1)
  amount: number;
}

export class CreateCustomerCollectionDto {
  @ApiProperty({
    format: 'uuid',
    description: 'One per submission: a retry with the same id stores one row',
  })
  @IsUUID()
  clientRequestId: string;

  @ApiProperty({ example: '2026-12-05', description: 'Not after today' })
  @IsDateOnly()
  collectedDate: string;

  @ApiProperty({ example: 400000, description: 'Whole dong, at least 1' })
  @IsInt()
  @Min(1)
  amount: number;

  @ApiProperty({ enum: CollectionMethod })
  @IsEnum(CollectionMethod, { message: 'Unknown collection method.' })
  method: CollectionMethod;

  @ApiPropertyOptional({ maxLength: COLLECTION_NOTE_MAX })
  @IsOptional()
  @Transform((params) => trim({ value: nullAsAbsent(params) }))
  @IsString()
  @MaxLength(COLLECTION_NOTE_MAX, {
    message: `Note must not exceed ${COLLECTION_NOTE_MAX} characters.`,
  })
  note?: string;
}

export class VoidEntryDto {
  @ApiProperty({ maxLength: VOID_REASON_MAX })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Reason must not be empty.' })
  @MaxLength(VOID_REASON_MAX, {
    message: `Reason must not exceed ${VOID_REASON_MAX} characters.`,
  })
  reason: string;
}
