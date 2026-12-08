import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDate,
  IsInt,
  Min,
  ValidateNested,
} from 'class-validator';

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

/** The draft of a whole revision, saved in one go. */
export class BulkBomLinesDto {
  @ApiProperty({
    description:
      'The `updatedAt` of the revision the client edited from; a newer one answers 409',
  })
  @Type(() => Date)
  @IsDate({ message: 'baseUpdatedAt must be the revision updatedAt.' })
  baseUpdatedAt: Date;

  @ApiProperty({ type: [BulkUpdateBomLineDto] })
  @IsArray()
  @ArrayMaxSize(MAX_BULK_BOM_CHANGES)
  @ValidateNested({ each: true })
  @Type(() => BulkUpdateBomLineDto)
  update: BulkUpdateBomLineDto[];

  @ApiProperty({ type: [BulkCreateBomLineDto] })
  @IsArray()
  @ArrayMaxSize(MAX_BULK_BOM_CHANGES)
  @ValidateNested({ each: true })
  @Type(() => BulkCreateBomLineDto)
  create: BulkCreateBomLineDto[];
}
