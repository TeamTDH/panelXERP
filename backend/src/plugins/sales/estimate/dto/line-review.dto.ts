import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsDate } from 'class-validator';

export class LineReviewDto {
  @ApiProperty({
    description: 'true marks the line reviewed, false unmarks it',
  })
  @IsBoolean()
  reviewed: boolean;

  @ApiProperty({
    description:
      'The `updatedAt` of the revision the client is looking at; a newer one answers 409',
  })
  @Type(() => Date)
  @IsDate({ message: 'baseUpdatedAt must be the revision updatedAt.' })
  baseUpdatedAt: Date;
}
