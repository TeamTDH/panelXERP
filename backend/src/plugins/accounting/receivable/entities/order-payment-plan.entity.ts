import { Column, Entity } from 'typeorm';

import { BaseEntity } from '@shared/entities/base.entity';
import { numericColumnTransformer } from '@shared/utils/numeric-column.transformer';

/**
 * The payment schedule header of an order: one per order, created with its first milestone.
 * It snapshots what the order never changes after conversion. `order_id` carries no foreign
 * key: the order is locked by its own writers through the sales port.
 */
@Entity('order_payment_plans')
export class OrderPaymentPlan extends BaseEntity {
  @Column({ type: 'int', name: 'order_id' })
  orderId: number;

  @Column({ type: 'varchar', length: 30, name: 'order_code' })
  orderCode: string;

  @Column({ type: 'varchar', length: 255, name: 'customer_name' })
  customerName: string;

  @Column({
    type: 'varchar',
    length: 255,
    name: 'project_name',
    nullable: true,
  })
  projectName?: string | null;

  @Column({
    type: 'numeric',
    precision: 18,
    scale: 2,
    name: 'order_total',
    transformer: numericColumnTransformer,
  })
  orderTotal: number;
}
