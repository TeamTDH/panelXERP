import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDate,
  IsInt,
  IsOptional,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

import { MAX_PANEL_QUANTITY } from '@plugins/sales/estimate/constants/estimate.constant';
import {
  CreateBomLineDto,
  UpdateBomLineDto,
} from '@plugins/sales/estimate/dto/bom-line.dto';

/** One request carries at most this many changes, updates and creates together. */
export const MAX_BULK_BOM_CHANGES = 200;

export class BulkUpdateBomLineDto extends UpdateBomLineDto {
  @ApiProperty({ description: 'The saved line to change' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  id: number;

  @ApiProperty({ description: 'The panel the line belongs to' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  panelId: number;
}

export class BulkCreateBomLineDto extends CreateBomLineDto {
  @ApiProperty({ description: 'The panel that receives the new line' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  panelId: number;
}

/** A new quantity of a saved panel, under the same rules as editing the panel alone. */
export class BulkPanelQuantityDto {
  @ApiProperty({ description: 'The saved panel' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  id: number;

  @ApiProperty({ description: 'How many of the panel the estimate counts' })
  @Type(() => Number)
  // The pipe reports the path of a rejected entry (`panels.0.quantity`) in `errors[].field`,
  // which is how the client finds the cell the server refused.
  @IsInt()
  @Min(1)
  @Max(MAX_PANEL_QUANTITY)
  quantity: number;
}

/**
 * The draft of a whole revision, saved in one go. All four lists are optional, so a save may carry
 * only deletions or only panel quantities; `update + create + delete + panels` together are 1 to
 * `MAX_BULK_BOM_CHANGES`.
 */
export class BulkBomLinesDto {
  @ApiProperty({
    description:
      'The `updatedAt` of the revision the client edited from; a newer one answers 409',
  })
  @Type(() => Date)
  @IsDate({ message: 'baseUpdatedAt must be the revision updatedAt.' })
  baseUpdatedAt: Date;

  @ApiPropertyOptional({ type: [BulkUpdateBomLineDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_BULK_BOM_CHANGES)
  @ValidateNested({ each: true })
  @Type(() => BulkUpdateBomLineDto)
  update?: BulkUpdateBomLineDto[] = [];

  @ApiPropertyOptional({ type: [BulkCreateBomLineDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_BULK_BOM_CHANGES)
  @ValidateNested({ each: true })
  @Type(() => BulkCreateBomLineDto)
  create?: BulkCreateBomLineDto[] = [];

  @ApiPropertyOptional({
    type: [Number],
    description: 'Ids of the saved lines to delete',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_BULK_BOM_CHANGES)
  @Type(() => Number)
  @IsInt({ each: true })
  @Min(1, { each: true })
  delete?: number[] = [];

  @ApiPropertyOptional({ type: [BulkPanelQuantityDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_BULK_BOM_CHANGES)
  @ValidateNested({ each: true })
  @Type(() => BulkPanelQuantityDto)
  panels?: BulkPanelQuantityDto[] = [];
}
