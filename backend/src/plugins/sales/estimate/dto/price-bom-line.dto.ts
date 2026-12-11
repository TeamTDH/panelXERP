import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  Max,
  Min,
  ValidateBy,
  ValidateNested,
} from 'class-validator';

import {
  MAX_COST_LINE_AMOUNT,
  MAX_UNIT_COST,
  MAX_UNIT_COST_ITEMS,
} from '@plugins/sales/estimate/constants/estimate.constant';

/** The cost sales fills on a BOM line of a submitted revision. */
export class PriceBomLineDto {
  @ApiProperty({
    description: 'Cost of one unit in VND, up to 2 decimals',
    minimum: 0,
  })
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Unit cost must be a number with at most 2 decimals.' },
  )
  @Min(0, { message: 'Unit cost must not be negative.' })
  @Max(MAX_UNIT_COST, { message: 'Unit cost is too large.' })
  unitCost: number;
}

/**
 * At most 2 decimals. class-validator's own `maxDecimalPlaces` throws (a 500) on a number written
 * with an exponent such as 1e-7, so the check rounds instead.
 */
const MaxTwoDecimals = () =>
  ValidateBy({
    name: 'maxTwoDecimals',
    validator: {
      validate: (value: unknown) =>
        typeof value === 'number' && Number(value.toFixed(2)) === value,
      defaultMessage: () => 'Unit cost must have at most 2 decimals.',
    },
  });

/**
 * One cost of the bulk save. No `@Type(() => Number)`: it would turn `""`, `[]` or `false` into 0
 * and a blank pasted cell would wipe a real price, so only a JSON number passes.
 */
export class UnitCostItemDto {
  @ApiProperty({ description: 'The BOM line of the revision being priced' })
  @IsInt({ message: 'lineId must be an integer.' })
  @Min(1)
  lineId: number;

  @ApiProperty({
    description: 'Cost of one unit in VND, up to 2 decimals',
    minimum: 0,
  })
  @IsNumber({}, { message: 'Unit cost must be a number.' })
  @MaxTwoDecimals()
  @Min(0, { message: 'Unit cost must not be negative.' })
  @Max(MAX_UNIT_COST, { message: 'Unit cost is too large.' })
  unitCost: number;
}

/** One cost line amount of the bulk save; whole VND, and only a JSON number passes, as above. */
export class CostLineAmountItemDto {
  @ApiProperty({ description: 'The cost line of the revision being priced' })
  @IsInt({ message: 'lineId must be an integer.' })
  @Min(1)
  lineId: number;

  @ApiProperty({ description: 'Amount in whole VND', minimum: 0 })
  @IsInt({ message: 'Amount must be a whole number of VND.' })
  @Min(0, { message: 'Amount must not be negative.' })
  @Max(MAX_COST_LINE_AMOUNT, { message: 'Amount is too large.' })
  amount: number;
}

/**
 * What sales typed for a whole revision, saved together: unit costs of BOM lines and amounts of
 * cost lines. Both lists are optional here and `items + costLines` is checked as 1 to
 * `MAX_UNIT_COST_ITEMS` by the service, so a body with neither (or a `null`) is still a 400.
 */
export class BulkPriceBomLinesDto {
  @ApiPropertyOptional({ type: [UnitCostItemDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_UNIT_COST_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => UnitCostItemDto)
  items?: UnitCostItemDto[];

  @ApiPropertyOptional({ type: [CostLineAmountItemDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_UNIT_COST_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => CostLineAmountItemDto)
  costLines?: CostLineAmountItemDto[];
}
