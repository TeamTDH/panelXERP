import { Column, Entity } from 'typeorm';

import { BaseEntity } from '@shared/entities/base.entity';
import { numericColumnTransformer } from '@shared/utils/numeric-column.transformer';

import { VOID_REASON_MAX } from '@plugins/accounting/receivable/constants/receivable.constant';

/**
 * An invoice issued to the customer against one milestone, in whole dong. Append-only: a wrong
 * one is voided, which takes it out of every sum. `order_id` carries no foreign key.
 */
@Entity('customer_invoices')
export class CustomerInvoice extends BaseEntity {
  @Column({ type: 'int', name: 'milestone_id' })
  milestoneId: number;

  @Column({ type: 'int', name: 'order_id' })
  orderId: number;

  @Column({ type: 'varchar', length: 50, name: 'invoice_no' })
  invoiceNo: string;

  @Column({ type: 'date', name: 'invoice_date' })
  invoiceDate: string;

  @Column({
    type: 'numeric',
    precision: 18,
    scale: 0,
    transformer: numericColumnTransformer,
  })
  amount: number;

  @Column({ type: 'timestamptz', name: 'voided_at', nullable: true })
  voidedAt?: Date | null;

  @Column({ type: 'int', name: 'voided_by', nullable: true })
  voidedBy?: number | null;

  @Column({
    type: 'varchar',
    length: VOID_REASON_MAX,
    name: 'void_reason',
    nullable: true,
  })
  voidReason?: string | null;
}
