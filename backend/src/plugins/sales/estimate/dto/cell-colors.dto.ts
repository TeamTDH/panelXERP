import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

/** The cells of a BOM line that can be colored; never a price column. */
export const CELL_COLOR_COLUMNS = [
  'itemCode',
  'itemName',
  'itemBrand',
  'itemUnit',
  'quantity',
  'note',
] as const;
export type CellColorColumn = (typeof CELL_COLOR_COLUMNS)[number];

/** The palette: fixed names, so a stored value can never carry a free-form string. */
export const CELL_COLORS = [
  'yellow',
  'green',
  'blue',
  'red',
  'orange',
  'gray',
] as const;
export type CellColor = (typeof CELL_COLORS)[number];

/** One request carries at most this many cell changes. */
export const MAX_CELL_COLOR_CHANGES = 200;

export class CellColorChangeDto {
  @ApiProperty({ description: 'The saved BOM line' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  lineId: number;

  @ApiProperty({ enum: CELL_COLOR_COLUMNS })
  @IsIn(CELL_COLOR_COLUMNS)
  column: CellColorColumn;

  @ApiProperty({
    enum: CELL_COLORS,
    nullable: true,
    description: 'The color to give the cell; null clears it',
  })
  @ValidateIf((change: CellColorChangeDto) => change.color !== null)
  @IsIn(CELL_COLORS)
  color: CellColor | null;
}

export class CellColorsDto {
  @ApiProperty({ type: [CellColorChangeDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_CELL_COLOR_CHANGES)
  @ValidateNested({ each: true })
  @Type(() => CellColorChangeDto)
  changes: CellColorChangeDto[];
}
