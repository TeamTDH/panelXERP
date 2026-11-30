import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CustomerCollection } from '@plugins/accounting/receivable/entities/customer-collection.entity';
import { CustomerInvoice } from '@plugins/accounting/receivable/entities/customer-invoice.entity';
import { OrderPaymentPlan } from '@plugins/accounting/receivable/entities/order-payment-plan.entity';
import { PaymentMilestone } from '@plugins/accounting/receivable/entities/payment-milestone.entity';
import { ReceivableController } from '@plugins/accounting/receivable/receivable.controller';
import { CustomerCollectionService } from '@plugins/accounting/receivable/services/customer-collection.service';
import { CustomerInvoiceService } from '@plugins/accounting/receivable/services/customer-invoice.service';
import { PaymentMilestoneService } from '@plugins/accounting/receivable/services/payment-milestone.service';
import { ReceivableAccess } from '@plugins/accounting/receivable/services/receivable-access.service';
import { ReceivableQueryService } from '@plugins/accounting/receivable/services/receivable-query.service';
import { SalesSharedModule } from '@plugins/sales/_shared/sales-shared.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      OrderPaymentPlan,
      PaymentMilestone,
      CustomerInvoice,
      CustomerCollection,
    ]),
    SalesSharedModule,
  ],
  controllers: [ReceivableController],
  providers: [
    ReceivableAccess,
    PaymentMilestoneService,
    CustomerInvoiceService,
    CustomerCollectionService,
    ReceivableQueryService,
  ],
})
export class ReceivableModule {}
