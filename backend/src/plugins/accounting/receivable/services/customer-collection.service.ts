import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Decimal } from 'decimal.js';
import { DataSource, type EntityManager } from 'typeorm';

import { isPostgresUniqueViolation } from '@shared/utils/db-error.util';

import {
  CreateCustomerCollectionDto,
  VoidEntryDto,
} from '@plugins/accounting/receivable/dto/customer-balance.dto';
import {
  assertNotFuture,
  milestoneFigures,
} from '@plugins/accounting/receivable/services/milestone-figures';
import { MILESTONE_NOT_FOUND } from '@plugins/accounting/receivable/services/payment-milestone.service';
import { ReceivableAccess } from '@plugins/accounting/receivable/services/receivable-access.service';

import type { AuthUserPayload } from '@kernel/core/auth/decorators/auth.decorators';

export const COLLECTION_NOT_FOUND = 'Collection not found';
const REQUEST_ID_USED = 'Request id already used';

export interface CustomerCollectionView {
  id: number;
  milestoneId: number;
  orderId: number;
  clientRequestId: string;
  collectedDate: string;
  amount: number;
  method: string;
  note: string | null;
  voidedAt: string | null;
}

/** A write's answer: `created` is false for a replay of an earlier request. */
export interface CollectionWrite {
  collection: CustomerCollectionView;
  created: boolean;
}

interface CollectionRow {
  id: number;
  milestoneId: number;
  orderId: number;
  clientRequestId: string;
  collectedDate: string;
  amount: string;
  method: string;
  note: string | null;
  voidedAt: string | null;
}

const COLUMNS = `id, milestone_id AS "milestoneId", order_id AS "orderId",
  client_request_id AS "clientRequestId", collected_date::text AS "collectedDate",
  amount::text AS amount, method, note, voided_at AS "voidedAt"`;

const toView = (row: CollectionRow): CustomerCollectionView => ({
  ...row,
  amount: Number(row.amount),
});

/**
 * Writes of the collections of a milestone. Every one takes the order row, then checks the
 * actor's scope (404), then the milestone row. A create looks its `clientRequestId` up first of
 * all, so a retry of a request that settled the milestone still answers with the first record;
 * only then does it refuse a cancelled order (409) and apply the balance rules.
 */
@Injectable()
export class CustomerCollectionService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly access: ReceivableAccess,
  ) {}

  async create(
    milestoneId: number,
    dto: CreateCustomerCollectionDto,
    actor: AuthUserPayload,
  ): Promise<CollectionWrite> {
    assertNotFuture(dto.collectedDate, 'Collection date');
    const orderId = await this.access.orderOf(
      this.dataSource.manager,
      'payment_milestones',
      milestoneId,
      MILESTONE_NOT_FOUND,
    );
    return this.dataSource.transaction(async (manager) => {
      const order = await this.access.lockOrder(
        manager,
        actor,
        orderId,
        MILESTONE_NOT_FOUND,
      );
      const milestone = await this.access.lockMilestoneForBalance(
        manager,
        milestoneId,
      );
      if (!milestone || milestone.deleted) {
        throw new NotFoundException(MILESTONE_NOT_FOUND);
      }
      const replay = await this.replayOf(manager, milestoneId, dto);
      if (replay) return { collection: replay, created: false };
      this.access.assertNotCancelled(order, 'collection');

      const { invoiced, collected, firstInvoiceDate } = await milestoneFigures(
        manager,
        milestoneId,
      );
      if (firstInvoiceDate && dto.collectedDate < firstInvoiceDate) {
        throw new BadRequestException(
          'Collection date must not be before the first invoice of the milestone.',
        );
      }
      const remaining = invoiced.minus(collected);
      if (new Decimal(dto.amount).gt(remaining)) {
        throw new ConflictException(
          `Amount exceeds the remaining balance (remaining: ${remaining.toFixed(0)}).`,
        );
      }
      try {
        const [row]: CollectionRow[] = await manager.query(
          `INSERT INTO customer_collections
             (milestone_id, order_id, client_request_id, collected_date, amount, method, note,
              created_by, updated_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8) RETURNING ${COLUMNS}`,
          [
            milestoneId,
            orderId,
            dto.clientRequestId,
            dto.collectedDate,
            new Decimal(dto.amount).toFixed(0),
            dto.method,
            dto.note || null,
            actor.userId,
          ],
        );
        return { collection: toView(row), created: true };
      } catch (error: unknown) {
        // The same request id on another order, which this order's lock does not cover.
        if (isPostgresUniqueViolation(error)) {
          throw new ConflictException(REQUEST_ID_USED);
        }
        throw error;
      }
    });
  }

  /** A void keeps the row and reopens the balance; always allowed, once. */
  async voidCollection(
    id: number,
    dto: VoidEntryDto,
    actor: AuthUserPayload,
  ): Promise<CustomerCollectionView> {
    const [located]: Array<{ order_id: number; milestone_id: number }> =
      await this.dataSource.query(
        `SELECT order_id, milestone_id FROM customer_collections
          WHERE id = $1 AND is_deleted = false`,
        [id],
      );
    if (!located) throw new NotFoundException(COLLECTION_NOT_FOUND);
    return this.dataSource.transaction(async (manager) => {
      await this.access.lockOrder(
        manager,
        actor,
        located.order_id,
        COLLECTION_NOT_FOUND,
      );
      await this.access.lockMilestoneForBalance(manager, located.milestone_id);
      const [collection]: Array<{ voided_at: Date | null }> =
        await manager.query(
          `SELECT voided_at FROM customer_collections
            WHERE id = $1 AND is_deleted = false FOR UPDATE`,
          [id],
        );
      if (!collection) throw new NotFoundException(COLLECTION_NOT_FOUND);
      if (collection.voided_at) {
        throw new ConflictException('The collection is already void.');
      }
      const [updated]: [CollectionRow[], number] = await manager.query(
        `UPDATE customer_collections
            SET voided_at = NOW(), voided_by = $2, void_reason = $3,
                updated_by = $2, updated_at = NOW()
          WHERE id = $1 RETURNING ${COLUMNS}`,
        [id, actor.userId, dto.reason],
      );
      return toView(updated[0]);
    });
  }

  /**
   * The earlier record of this request id: the same body returns it, another body is a clash.
   * Looked up before any rule, under the locks, so a retry never meets the balance it settled.
   */
  private async replayOf(
    manager: EntityManager,
    milestoneId: number,
    dto: CreateCustomerCollectionDto,
  ): Promise<CustomerCollectionView | null> {
    const [row]: CollectionRow[] = await manager.query(
      `SELECT ${COLUMNS} FROM customer_collections
        WHERE client_request_id = $1 AND is_deleted = false`,
      [dto.clientRequestId],
    );
    if (!row) return null;
    const same =
      row.milestoneId === milestoneId &&
      row.collectedDate === dto.collectedDate &&
      new Decimal(row.amount).eq(dto.amount) &&
      row.method === (dto.method as string) &&
      // The create path stores an empty note as null, so the retry is compared the same way.
      (row.note ?? null) === (dto.note || null);
    if (!same) throw new ConflictException(REQUEST_ID_USED);
    return toView(row);
  }
}
