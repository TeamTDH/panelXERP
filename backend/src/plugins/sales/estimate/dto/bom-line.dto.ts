import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

import {
  MAX_BOM_QUANTITY,
  MAX_NOTE_LENGTH,
} from '@plugins/sales/estimate/constants/estimate.constant';

/** The widths of the stored copy of the item (`EstimateBomLine`). */
export const MAX_ITEM_NAME_LENGTH = 255;
export const MAX_ITEM_UNIT_LENGTH = 20;
export const MAX_ITEM_BRAND_LENGTH = 255;

/**
 * A line is either a catalog line (`itemId`) or a free-hand one, a material the engineer types
 * in that is not in the catalog (`itemName` + `itemUnit`, brand optional). A free-hand line
 * starts at cost 0 and sales prices it like any other.
 */
export class CreateBomLineDto {
  @ApiPropertyOptional({
    description: 'Catalog item; leave out for a free-hand line',
  })
  @ValidateIf((line: CreateBomLineDto) => line.itemId !== undefined)
  @Type(() => Number)
  @IsInt({ message: 'Item must be a catalog item id.' })
  @Min(1, { message: 'Item must be a catalog item id.' })
  itemId?: number;

  @ApiPropertyOptional({
    maxLength: MAX_ITEM_NAME_LENGTH,
    description: 'Required when there is no itemId',
  })
  @ValidateIf((line: CreateBomLineDto) => line.itemId === undefined)
  @IsString({ message: 'Item name is required without a catalog item.' })
  @IsNotEmpty({ message: 'Item name is required without a catalog item.' })
  @MaxLength(MAX_ITEM_NAME_LENGTH, {
    message: `Item name must not exceed ${MAX_ITEM_NAME_LENGTH} characters.`,
  })
  itemName?: string;

  @ApiPropertyOptional({
    maxLength: MAX_ITEM_UNIT_LENGTH,
    description: 'Required when there is no itemId',
  })
  @ValidateIf((line: CreateBomLineDto) => line.itemId === undefined)
  @IsString({ message: 'Unit is required without a catalog item.' })
  @IsNotEmpty({ message: 'Unit is required without a catalog item.' })
  @MaxLength(MAX_ITEM_UNIT_LENGTH, {
    message: `Unit must not exceed ${MAX_ITEM_UNIT_LENGTH} characters.`,
  })
  itemUnit?: string;

  @ApiPropertyOptional({ maxLength: MAX_ITEM_BRAND_LENGTH, nullable: true })
  @ValidateIf((line: CreateBomLineDto) => line.itemId === undefined)
  @IsOptional()
  @IsString({ message: 'Brand must be a string.' })
  @MaxLength(MAX_ITEM_BRAND_LENGTH, {
    message: `Brand must not exceed ${MAX_ITEM_BRAND_LENGTH} characters.`,
  })
  itemBrand?: string | null;

  @ApiProperty({ description: 'Quantity, up to 3 decimals', minimum: 0.001 })
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 3 },
    { message: 'Quantity must be a number with at most 3 decimals.' },
  )
  @Min(0.001, { message: 'Quantity must be greater than 0.' })
  @Max(MAX_BOM_QUANTITY, { message: 'Quantity is too large.' })
  quantity: number;

  @ApiPropertyOptional({ maxLength: MAX_NOTE_LENGTH, nullable: true })
  @IsOptional()
  @IsString({ message: 'Note must be a string.' })
  @MaxLength(MAX_NOTE_LENGTH, {
    message: `Note must not exceed ${MAX_NOTE_LENGTH} characters.`,
  })
  note?: string | null;
}

/** The item of a line is fixed: to use another one, delete the line and add a new one. */
export class UpdateBomLineDto extends PartialType(
  OmitType(CreateBomLineDto, [
    'itemId',
    'itemName',
    'itemUnit',
    'itemBrand',
  ] as const),
) {}
