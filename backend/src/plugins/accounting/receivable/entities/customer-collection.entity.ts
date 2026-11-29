import { Column, Entity } from 'typeorm';

import { BaseEntity } from '@shared/entities/base.entity';
import { numericColumnTransformer } from '@shared/utils/numeric-column.transformer';

import {
  COLLECTION_NOTE_MAX,
  CollectionMethod,
  VOID_REASON_MAX,
} from '@plugins/accounting/receivable/constants/receivable.constant';

/**
 * Money received against one milestone, in whole dong. Append-only: a wrong one is voided.
 * `client_request_id` makes a retry of the same submission store one row.
 */
@Entity('customer_collections')
export class CustomerCollection extends BaseEntity {
  @Column({ type: 'int', name: 'milestone_id' })
  milestoneId: number;

  @Column({ type: 'int', name: 'order_id' })
  orderId: number;

  @Column({ type: 'uuid', name: 'client_request_id' })
  clientRequestId: string;

  @Column({ type: 'date', name: 'collected_date' })
  collectedDate: string;

  @Column({
    type: 'numeric',
    precision: 18,
    scale: 0,
    transformer: numericColumnTransformer,
  })
  amount: number;

  @Column({ type: 'varchar', length: 20 })
  method: CollectionMethod;

  @Column({ type: 'varchar', length: COLLECTION_NOTE_MAX, nullable: true })
  note?: string | null;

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
