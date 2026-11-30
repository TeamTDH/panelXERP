import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

import { IsDateOnly } from '@shared/validators/is-date-only.validator';

import { SUPPLIER_INVOICE_NO_MAX } from '@plugins/accounting/payable/constants/payable.constant';
import {
  nullAsAbsent,
  trim,
} from '@plugins/accounting/receivable/dto/dto-transforms';

/** The supplier is the purchase order's: a request that names one is refused, not ignored. */
export class CreateSupplierInvoiceDto {
  @ApiProperty({ maxLength: SUPPLIER_INVOICE_NO_MAX, example: 'HD-0001' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Invoice number must not be empty.' })
  @MaxLength(SUPPLIER_INVOICE_NO_MAX, {
    message: `Invoice number must not exceed ${SUPPLIER_INVOICE_NO_MAX} characters.`,
  })
  invoiceNo: string;

  @ApiProperty({ example: '2026-12-01', description: 'Not after today' })
  @IsDateOnly()
  invoiceDate: string;

  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'When payment is due; not before the invoice date',
  })
  @IsOptional()
  @Transform(nullAsAbsent)
  @IsDateOnly()
  dueDate?: string;

  @ApiProperty({ example: 500000, description: 'Whole dong, at least 1' })
  @IsInt()
  @Min(1)
  amount: number;
}
