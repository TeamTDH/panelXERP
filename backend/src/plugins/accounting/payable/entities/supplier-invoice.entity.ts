import { Column, Entity } from 'typeorm';

import { BaseEntity } from '@shared/entities/base.entity';
import { numericColumnTransformer } from '@shared/utils/numeric-column.transformer';

import { SUPPLIER_INVOICE_NO_MAX } from '@plugins/accounting/payable/constants/payable.constant';
import { VOID_REASON_MAX } from '@plugins/accounting/receivable/constants/receivable.constant';

/**
 * An invoice a supplier issued against one purchase order, in whole dong. Append-only: a wrong
 * one is voided, which takes it out of every sum. `purchase_order_id` and `supplier_id` carry no
 * foreign key; the supplier is copied from the locked order.
 */
@Entity('supplier_invoices')
export class SupplierInvoice extends BaseEntity {
  @Column({ type: 'int', name: 'purchase_order_id' })
  purchaseOrderId: number;

  @Column({ type: 'int', name: 'supplier_id' })
  supplierId: number;

  @Column({
    type: 'varchar',
    length: SUPPLIER_INVOICE_NO_MAX,
    name: 'invoice_no',
  })
  invoiceNo: string;

  @Column({ type: 'date', name: 'invoice_date' })
  invoiceDate: string;

  @Column({ type: 'date', name: 'due_date', nullable: true })
  dueDate?: string | null;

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
