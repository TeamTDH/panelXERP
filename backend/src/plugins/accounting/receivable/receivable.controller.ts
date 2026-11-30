import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Res,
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

import { DbIdPipe } from '@plugins/accounting/_shared/pipes/db-id.pipe';
import {
  CreateCustomerCollectionDto,
  CreateCustomerInvoiceDto,
  VoidEntryDto,
} from '@plugins/accounting/receivable/dto/customer-balance.dto';
import {
  CreatePaymentMilestoneDto,
  UpdatePaymentMilestoneDto,
} from '@plugins/accounting/receivable/dto/payment-milestone.dto';
import { ReceivableFilterDto } from '@plugins/accounting/receivable/dto/receivable-filter.dto';
import {
  RECEIVABLE_MANAGE,
  RECEIVABLE_READ,
} from '@plugins/accounting/receivable/permissions/receivable.permissions';
import { CustomerCollectionService } from '@plugins/accounting/receivable/services/customer-collection.service';
import { CustomerInvoiceService } from '@plugins/accounting/receivable/services/customer-invoice.service';
import { PaymentMilestoneService } from '@plugins/accounting/receivable/services/payment-milestone.service';
import { ReceivableQueryService } from '@plugins/accounting/receivable/services/receivable-query.service';

import type { AuthUserPayload } from '@kernel/core/auth/decorators/auth.decorators';
import type { Response } from 'express';

@ApiTags('accounting/receivable')
@ApiBearerAuth()
@Controller('accounting')
export class ReceivableController {
  constructor(
    private readonly milestones: PaymentMilestoneService,
    private readonly invoices: CustomerInvoiceService,
    private readonly collections: CustomerCollectionService,
    private readonly queries: ReceivableQueryService,
  ) {}

  @Get('receivables')
  @RequirePermission(RECEIVABLE_READ)
  @ApiOperation({
    summary: 'The customer-debt list',
    description:
      'Orders with a payment schedule and what is still to collect, overdue first; with planned=no, the orders still to be scheduled. Sales see only the orders they own.',
  })
  @ApiResponse({
    status: 200,
    description: 'A page of orders with their figures',
  })
  @ApiResponse({ status: 400, description: 'A filter value out of bounds' })
  @ApiResponse({
    status: 403,
    description: 'Forbidden — requires receivable:read',
  })
  list(
    @Query() query: ReceivableFilterDto,
    @CurrentUser() user: AuthUserPayload,
  ) {
    return this.queries.list(query, user);
  }

  @Get('orders/:orderId')
  @RequirePermission(RECEIVABLE_READ)
  @ApiOperation({
    summary: 'One order’s payment page',
    description:
      'The order header, its milestones with their invoices and collections (voided rows flagged and left out of the figures), and the order figures. Without receivable:manage the collection notes and void reasons are left out.',
  })
  @ApiParam({ name: 'orderId', type: Number })
  @ApiResponse({ status: 200, description: 'The order’s payment page' })
  @ApiResponse({
    status: 403,
    description: 'Forbidden — requires receivable:read',
  })
  @ApiResponse({
    status: 404,
    description: 'No such order in the caller’s scope',
  })
  getOrder(
    @Param('orderId', DbIdPipe) orderId: number,
    @CurrentUser() user: AuthUserPayload,
  ) {
    return this.queries.getOrder(orderId, user);
  }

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
    @Param('orderId', DbIdPipe) orderId: number,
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
    description:
      'The order is cancelled, the milestones exceed its total, or the amount is below what is invoiced',
  })
  update(
    @Param('id', DbIdPipe) id: number,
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
    description:
      'A soft delete: the row stays and leaves every sum. Refused while it has a live invoice or collection.',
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
  @ApiResponse({
    status: 409,
    description: 'The order is cancelled, or the milestone has live children',
  })
  async remove(
    @Param('id', DbIdPipe) id: number,
    @CurrentUser() user: AuthUserPayload,
  ): Promise<void> {
    await this.milestones.remove(id, user);
  }

  @Post('milestones/:id/invoices')
  @RequirePermission(RECEIVABLE_MANAGE)
  @ApiOperation({
    summary: 'Record a customer invoice against a milestone',
    description:
      'Number (unique among live invoices, any case), date not after today, whole-dong amount within what the milestone has left to invoice.',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiBody({ type: CreateCustomerInvoiceDto })
  @ApiResponse({ status: 201, description: 'The invoice' })
  @ApiResponse({
    status: 400,
    description: 'A value out of bounds, or a future date',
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
    description:
      'The order is cancelled, the number is taken, or the amount exceeds what is left',
  })
  createInvoice(
    @Param('id', DbIdPipe) id: number,
    @Body() dto: CreateCustomerInvoiceDto,
    @CurrentUser() user: AuthUserPayload,
  ) {
    return this.invoices.create(id, dto, user);
  }

  @Post('invoices/:id/void')
  @HttpCode(200)
  @RequirePermission(RECEIVABLE_MANAGE)
  @ApiOperation({
    summary: 'Void a customer invoice',
    description:
      'The row stays with its reason and leaves every sum; allowed on a cancelled order.',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiBody({ type: VoidEntryDto })
  @ApiResponse({ status: 200, description: 'The voided invoice' })
  @ApiResponse({ status: 400, description: 'Reason missing or too long' })
  @ApiResponse({
    status: 403,
    description: 'Forbidden — requires receivable:manage',
  })
  @ApiResponse({
    status: 404,
    description: 'No such invoice in the caller’s scope',
  })
  @ApiResponse({
    status: 409,
    description:
      'Already void, or collections would exceed what remains invoiced',
  })
  voidInvoice(
    @Param('id', DbIdPipe) id: number,
    @Body() dto: VoidEntryDto,
    @CurrentUser() user: AuthUserPayload,
  ) {
    return this.invoices.voidInvoice(id, dto, user);
  }

  @Post('milestones/:id/collections')
  @RequirePermission(RECEIVABLE_MANAGE)
  @ApiOperation({
    summary: 'Record a collection against a milestone',
    description:
      'Never more than the milestone has invoiced and not yet collected. The first call answers 201; a retry with the same clientRequestId and body answers 200 with the first record.',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiBody({ type: CreateCustomerCollectionDto })
  @ApiResponse({ status: 200, description: 'A retry: the first record' })
  @ApiResponse({ status: 201, description: 'The collection' })
  @ApiResponse({
    status: 400,
    description: 'A value out of bounds, or a date out of range',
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
    description:
      'The order is cancelled, the amount exceeds the remaining balance, or the request id is used with another body',
  })
  async createCollection(
    @Param('id', DbIdPipe) id: number,
    @Body() dto: CreateCustomerCollectionDto,
    @CurrentUser() user: AuthUserPayload,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { collection, created } = await this.collections.create(
      id,
      dto,
      user,
    );
    res.status(created ? 201 : 200);
    return collection;
  }

  @Post('collections/:id/void')
  @HttpCode(200)
  @RequirePermission(RECEIVABLE_MANAGE)
  @ApiOperation({
    summary: 'Void a collection',
    description:
      'Always allowed, once: the row stays with its reason and the balance reopens.',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiBody({ type: VoidEntryDto })
  @ApiResponse({ status: 200, description: 'The voided collection' })
  @ApiResponse({ status: 400, description: 'Reason missing or too long' })
  @ApiResponse({
    status: 403,
    description: 'Forbidden — requires receivable:manage',
  })
  @ApiResponse({
    status: 404,
    description: 'No such collection in the caller’s scope',
  })
  @ApiResponse({ status: 409, description: 'Already void' })
  voidCollection(
    @Param('id', DbIdPipe) id: number,
    @Body() dto: VoidEntryDto,
    @CurrentUser() user: AuthUserPayload,
  ) {
    return this.collections.voidCollection(id, dto, user);
  }
}
