import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import {
  CurrentUser,
  RequirePermission,
} from '@kernel/core/auth/decorators/auth.decorators';

import {
  CreatePaymentMilestoneDto,
  UpdatePaymentMilestoneDto,
} from '@plugins/accounting/receivable/dto/payment-milestone.dto';
import { RECEIVABLE_MANAGE } from '@plugins/accounting/receivable/permissions/receivable.permissions';
import { PaymentMilestoneService } from '@plugins/accounting/receivable/services/payment-milestone.service';

import type { AuthUserPayload } from '@kernel/core/auth/decorators/auth.decorators';

@ApiTags('accounting/receivable')
@ApiBearerAuth()
@Controller('accounting')
export class ReceivableController {
  constructor(private readonly milestones: PaymentMilestoneService) {}

  @Post('orders/:orderId/milestones')
  @RequirePermission(RECEIVABLE_MANAGE)
  @ApiOperation({
    summary: 'Add a payment milestone to an order',
    description:
      'Name, due date and exactly one of percent or amount. The amount is whole dong; the schedule never exceeds the order total.',
  })
  @ApiParam({ name: 'orderId', type: Number })
  @ApiBody({ type: CreatePaymentMilestoneDto })
  @ApiResponse({ status: 201, description: 'The milestone' })
  @ApiResponse({
    status: 400,
    description: 'Percent and amount both or neither, or a value out of bounds',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden — requires receivable:manage',
  })
  @ApiResponse({
    status: 404,
    description: 'No such order in the caller’s scope',
  })
  @ApiResponse({
    status: 409,
    description: 'The order is cancelled, or the milestones exceed its total',
  })
  create(
    @Param('orderId', ParseIntPipe) orderId: number,
    @Body() dto: CreatePaymentMilestoneDto,
    @CurrentUser() user: AuthUserPayload,
  ) {
    return this.milestones.create(orderId, dto, user);
  }

  @Patch('milestones/:id')
  @RequirePermission(RECEIVABLE_MANAGE)
  @ApiOperation({ summary: 'Edit a payment milestone' })
  @ApiParam({ name: 'id', type: Number })
  @ApiBody({ type: UpdatePaymentMilestoneDto })
  @ApiResponse({ status: 200, description: 'The milestone' })
  @ApiResponse({
    status: 400,
    description: 'Percent and amount both, or a value out of bounds',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden — requires receivable:manage',
  })
  @ApiResponse({
    status: 404,
    description: 'No such milestone in the caller’s scope',
  })
  @ApiResponse({
    status: 409,
    description: 'The order is cancelled, or the milestones exceed its total',
  })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePaymentMilestoneDto,
    @CurrentUser() user: AuthUserPayload,
  ) {
    return this.milestones.update(id, dto, user);
  }

  @Delete('milestones/:id')
  @HttpCode(204)
  @RequirePermission(RECEIVABLE_MANAGE)
  @ApiOperation({
    summary: 'Delete a payment milestone',
    description: 'A soft delete: the row stays and leaves every sum.',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 204, description: 'Deleted' })
  @ApiResponse({
    status: 403,
    description: 'Forbidden — requires receivable:manage',
  })
  @ApiResponse({
    status: 404,
    description: 'No such milestone in the caller’s scope',
  })
  @ApiResponse({ status: 409, description: 'The order is cancelled' })
  async remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUserPayload,
  ): Promise<void> {
    await this.milestones.remove(id, user);
  }
}
