import { Column, Entity } from 'typeorm';

import { BaseEntity } from '@shared/entities/base.entity';
import { numericColumnTransformer } from '@shared/utils/numeric-column.transformer';

import { MILESTONE_NAME_MAX } from '@plugins/accounting/receivable/constants/receivable.constant';

/**
 * One payment milestone of an order, in whole dong. `percent` is for display only: the amount
 * is converted when the milestone is written. Soft-deleted, never hard-deleted.
 */
@Entity('payment_milestones')
export class PaymentMilestone extends BaseEntity {
  @Column({ type: 'int', name: 'order_id' })
  orderId: number;

  @Column({ type: 'varchar', length: MILESTONE_NAME_MAX })
  name: string;

  @Column({
    type: 'numeric',
    precision: 5,
    scale: 2,
    nullable: true,
    transformer: numericColumnTransformer,
  })
  percent?: number | null;

  @Column({
    type: 'numeric',
    precision: 18,
    scale: 0,
    transformer: numericColumnTransformer,
  })
  amount: number;

  @Column({ type: 'date', name: 'due_date' })
  dueDate: string;
}
