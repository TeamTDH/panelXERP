import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { OrderPaymentPlan } from '@plugins/accounting/receivable/entities/order-payment-plan.entity';
import { PaymentMilestone } from '@plugins/accounting/receivable/entities/payment-milestone.entity';
import { ReceivableController } from '@plugins/accounting/receivable/receivable.controller';
import { PaymentMilestoneService } from '@plugins/accounting/receivable/services/payment-milestone.service';
import { ReceivableAccess } from '@plugins/accounting/receivable/services/receivable-access.service';
import { SalesSharedModule } from '@plugins/sales/_shared/sales-shared.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([OrderPaymentPlan, PaymentMilestone]),
    SalesSharedModule,
  ],
  controllers: [ReceivableController],
  providers: [ReceivableAccess, PaymentMilestoneService],
})
export class ReceivableModule {}
