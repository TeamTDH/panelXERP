import { PickType } from '@nestjs/swagger';

import { CreateRequestDto } from '@plugins/sales/request/dto/create-request.dto';

/** The target customer and the new title; everything else is copied from the source request. */
export class CloneRequestDto extends PickType(CreateRequestDto, [
  'customerId',
  'title',
] as const) {}
