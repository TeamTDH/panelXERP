import { Body, Controller, HttpCode, Param, Post } from '@nestjs/common';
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
import { CreateSupplierInvoiceDto } from '@plugins/accounting/payable/dto/supplier-invoice.dto';
import { PAYABLE_MANAGE } from '@plugins/accounting/payable/permissions/payable.permissions';
import { SupplierInvoiceService } from '@plugins/accounting/payable/services/supplier-invoice.service';
import { VoidEntryDto } from '@plugins/accounting/receivable/dto/customer-balance.dto';

import type { AuthUserPayload } from '@kernel/core/auth/decorators/auth.decorators';

@ApiTags('accounting/payable')
@ApiBearerAuth()
@Controller('accounting')
export class PayableController {
  constructor(private readonly invoices: SupplierInvoiceService) {}

  @Post('payables/:purchaseOrderId/invoices')
  @RequirePermission(PAYABLE_MANAGE)
  @ApiOperation({
    summary: 'Record a supplier invoice against a purchase order',
    description:
      'Number (unique per supplier among live invoices, any case), date not after today, optional due date not before it, whole-dong amount within what the order has left to invoice. The supplier is the order’s. Only an approved or later order takes one.',
  })
  @ApiParam({ name: 'purchaseOrderId', type: Number })
  @ApiBody({ type: CreateSupplierInvoiceDto })
  @ApiResponse({ status: 201, description: 'The supplier invoice' })
  @ApiResponse({
    status: 400,
    description:
      'A value out of bounds, a future date, or a due date too early',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden — requires payable:manage',
  })
  @ApiResponse({ status: 404, description: 'No such purchase order' })
  @ApiResponse({
    status: 409,
    description:
      'The order is not approved or later, the number is taken, or the invoices would exceed the order total',
  })
  create(
    @Param('purchaseOrderId', DbIdPipe) purchaseOrderId: number,
    @Body() dto: CreateSupplierInvoiceDto,
    @CurrentUser() user: AuthUserPayload,
  ) {
    return this.invoices.create(purchaseOrderId, dto, user);
  }

  @Post('supplier-invoices/:id/void')
  @HttpCode(200)
  @RequirePermission(PAYABLE_MANAGE)
  @ApiOperation({
    summary: 'Void a supplier invoice',
    description:
      'The row stays with its reason and leaves every sum; allowed on a purchase order of any status.',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiBody({ type: VoidEntryDto })
  @ApiResponse({ status: 200, description: 'The voided supplier invoice' })
  @ApiResponse({ status: 400, description: 'Reason missing or too long' })
  @ApiResponse({
    status: 403,
    description: 'Forbidden — requires payable:manage',
  })
  @ApiResponse({ status: 404, description: 'No such supplier invoice' })
  @ApiResponse({ status: 409, description: 'Already void' })
  voidInvoice(
    @Param('id', DbIdPipe) id: number,
    @Body() dto: VoidEntryDto,
    @CurrentUser() user: AuthUserPayload,
  ) {
    return this.invoices.voidInvoice(id, dto, user);
  }
}
