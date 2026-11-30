import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { SupplierInvoice } from '@plugins/accounting/payable/entities/supplier-invoice.entity';
import { PayableController } from '@plugins/accounting/payable/payable.controller';
import { SupplierInvoiceService } from '@plugins/accounting/payable/services/supplier-invoice.service';
import { InventorySharedModule } from '@plugins/inventory/_shared/inventory-shared.module';

@Module({
  imports: [TypeOrmModule.forFeature([SupplierInvoice]), InventorySharedModule],
  controllers: [PayableController],
  providers: [SupplierInvoiceService],
})
export class PayableModule {}
