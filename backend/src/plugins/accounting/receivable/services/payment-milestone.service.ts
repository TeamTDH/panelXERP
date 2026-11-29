import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Decimal } from 'decimal.js';
import { DataSource, type EntityManager } from 'typeorm';

import {
  CreatePaymentMilestoneDto,
  UpdatePaymentMilestoneDto,
} from '@plugins/accounting/receivable/dto/payment-milestone.dto';
import { milestoneFigures } from '@plugins/accounting/receivable/services/milestone-figures';
import {
  ORDER_NOT_FOUND,
  ReceivableAccess,
} from '@plugins/accounting/receivable/services/receivable-access.service';

import type { AuthUserPayload } from '@kernel/core/auth/decorators/auth.decorators';
import type { LockedFinanceOrder } from '@plugins/sales/_shared/ports/order-finance.port';

export const MILESTONE_NOT_FOUND = 'Payment milestone not found';

export interface PaymentMilestoneView {
  id: number;
  orderId: number;
  name: string;
  percent: number | null;
  amount: number;
  dueDate: string;
}

interface OtherMilestones {
  amounts: Decimal;
  percents: Decimal;
}

const wholeDong = (value: Decimal) =>
  value.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);

const RETURNING = `RETURNING id, order_id AS "orderId", name, percent::text AS percent,
  amount::text AS amount, due_date::text AS "dueDate"`;

type MilestoneRow = Omit<PaymentMilestoneView, 'percent' | 'amount'> & {
  percent: string | null;
  amount: string;
};

const toView = (row: MilestoneRow): PaymentMilestoneView => ({
  ...row,
  percent: row.percent === null ? null : Number(row.percent),
  amount: Number(row.amount),
});

/**
 * Writes of the payment milestones of an order. Every one takes the order row first (the lock
 * production takes first too), checks the actor's scope on it (404 before any state answer),
 * refuses a cancelled order (409), and only then applies the money rules on what it read under
 * that lock, so two writers can never both fit the same room.
 */
@Injectable()
export class PaymentMilestoneService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly access: ReceivableAccess,
  ) {}

  async create(
    orderId: number,
    dto: CreatePaymentMilestoneDto,
    actor: AuthUserPayload,
  ): Promise<PaymentMilestoneView> {
    if ((dto.percent === undefined) === (dto.amount === undefined)) {
      throw new BadRequestException('Send exactly one of percent or amount.');
    }
    return this.dataSource.transaction(async (manager) => {
      const order = await this.lockOrder(manager, actor, orderId);
      const others = await this.others(manager, orderId);
      const amount = this.resolveAmount(order, dto, others);
      await this.ensurePlan(manager, order, actor);
      const [row]: MilestoneRow[] = await manager.query(
        `INSERT INTO payment_milestones
           (order_id, name, percent, amount, due_date, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $6) ${RETURNING}`,
        [
          orderId,
          dto.name,
          dto.percent ?? null,
          amount.toFixed(0),
          dto.dueDate,
          actor.userId,
        ],
      );
      return toView(row);
    });
  }

  async update(
    id: number,
    dto: UpdatePaymentMilestoneDto,
    actor: AuthUserPayload,
  ): Promise<PaymentMilestoneView> {
    if (dto.percent !== undefined && dto.amount !== undefined) {
      throw new BadRequestException('Send only one of percent or amount.');
    }
    const orderId = await this.orderOf(this.dataSource.manager, id);
    return this.dataSource.transaction(async (manager) => {
      const order = await this.lockOrder(
        manager,
        actor,
        orderId,
        MILESTONE_NOT_FOUND,
      );
      await this.lockMilestone(manager, id);
      const sets = ['updated_by = $2', 'updated_at = NOW()'];
      const params: unknown[] = [id, actor.userId];
      const set = (column: string, value: unknown) => {
        params.push(value);
        sets.push(`${column} = $${params.length}`);
      };
      if (dto.name !== undefined) set('name', dto.name);
      if (dto.dueDate !== undefined) set('due_date', dto.dueDate);
      if (dto.percent !== undefined || dto.amount !== undefined) {
        const amount = this.resolveAmount(
          order,
          dto,
          await this.others(manager, orderId, id),
        );
        await this.assertNotBelowInvoiced(manager, id, amount);
        set('percent', dto.percent ?? null);
        set('amount', amount.toFixed(0));
      }
      const [updated]: [MilestoneRow[], number] = await manager.query(
        `UPDATE payment_milestones SET ${sets.join(', ')} WHERE id = $1 ${RETURNING}`,
        params,
      );
      return toView(updated[0]);
    });
  }

  /** Soft delete: the row stays with `is_deleted` and leaves every sum. */
  async remove(id: number, actor: AuthUserPayload): Promise<void> {
    const orderId = await this.orderOf(this.dataSource.manager, id);
    await this.dataSource.transaction(async (manager) => {
      await this.lockOrder(manager, actor, orderId, MILESTONE_NOT_FOUND);
      await this.lockMilestone(manager, id);
      await this.assertNoLiveChildren(manager, id);
      await manager.query(
        `UPDATE payment_milestones
            SET is_deleted = true, deleted_at = NOW(), deleted_by = $2,
                updated_by = $2, updated_at = NOW()
          WHERE id = $1`,
        [id, actor.userId],
      );
    });
  }

  /** The order row, scope (404), then the cancelled check (409), with the milestone routes' 404. */
  private async lockOrder(
    manager: EntityManager,
    actor: AuthUserPayload,
    orderId: number,
    notFound = ORDER_NOT_FOUND,
  ): Promise<LockedFinanceOrder> {
    const order = await this.access.lockOrder(
      manager,
      actor,
      orderId,
      notFound,
    );
    this.access.assertNotCancelled(order, 'payment milestone changes');
    return order;
  }

  private orderOf(manager: EntityManager, id: number): Promise<number> {
    return this.access.orderOf(
      manager,
      'payment_milestones',
      id,
      MILESTONE_NOT_FOUND,
    );
  }

  /** Re-reads the milestone `FOR UPDATE` under the order lock: a concurrent delete answers 404. */
  private async lockMilestone(
    manager: EntityManager,
    id: number,
  ): Promise<void> {
    const rows: unknown[] = await manager.query(
      `SELECT 1 FROM payment_milestones WHERE id = $1 AND is_deleted = false FOR UPDATE`,
      [id],
    );
    if (rows.length === 0) throw new NotFoundException(MILESTONE_NOT_FOUND);
  }

  /** An amount below what is already invoiced would leave the milestone over-invoiced: 409. */
  private async assertNotBelowInvoiced(
    manager: EntityManager,
    id: number,
    amount: Decimal,
  ): Promise<void> {
    const { invoiced } = await milestoneFigures(manager, id);
    if (amount.lt(invoiced)) {
      throw new ConflictException(
        `The milestone amount cannot go below what is already invoiced (invoiced: ${invoiced.toFixed(0)})`,
      );
    }
  }

  /** A milestone with a live invoice or collection stays; only voided children let it go. */
  private async assertNoLiveChildren(
    manager: EntityManager,
    id: number,
  ): Promise<void> {
    const rows: unknown[] = await manager.query(
      `SELECT 1 FROM customer_invoices
        WHERE milestone_id = $1 AND voided_at IS NULL AND is_deleted = false
       UNION ALL
       SELECT 1 FROM customer_collections
        WHERE milestone_id = $1 AND voided_at IS NULL AND is_deleted = false`,
      [id],
    );
    if (rows.length > 0) {
      throw new ConflictException(
        'The milestone has a live invoice or collection; void it first.',
      );
    }
  }

  /** Σ amounts and Σ percents of the order's live milestones, leaving `exceptId` out. */
  private async others(
    manager: EntityManager,
    orderId: number,
    exceptId = 0,
  ): Promise<OtherMilestones> {
    const [row]: Array<{ amounts: string; percents: string }> =
      await manager.query(
        `SELECT COALESCE(SUM(amount), 0)::text AS amounts,
                COALESCE(SUM(percent), 0)::text AS percents
           FROM payment_milestones
          WHERE order_id = $1 AND is_deleted = false AND id <> $2`,
        [orderId, exceptId],
      );
    return {
      amounts: new Decimal(row.amounts),
      percents: new Decimal(row.percents),
    };
  }

  /**
   * The whole-dong amount to store. A percent converts half-up, except that the write which
   * brings the percents to exactly 100.00 takes what the others leave, so the schedule adds up
   * to the total, rounded down to whole dong so a fractional total is never exceeded. The sum of amounts must fit the order total.
   */
  private resolveAmount(
    order: LockedFinanceOrder,
    dto: { percent?: number; amount?: number },
    others: OtherMilestones,
  ): Decimal {
    const total = new Decimal(order.total);
    const remaining = total.minus(others.amounts);
    let amount: Decimal;
    if (dto.percent !== undefined) {
      const percent = new Decimal(dto.percent);
      if (others.percents.plus(percent).eq(100)) {
        amount = remaining.toDecimalPlaces(0, Decimal.ROUND_DOWN);
      } else {
        amount = wholeDong(total.mul(percent).div(100));
        if (amount.lt(1)) {
          throw new BadRequestException(
            'The percent converts to less than 1 dong.',
          );
        }
      }
    } else {
      amount = new Decimal(dto.amount ?? 0);
    }
    if (amount.lt(1) || amount.gt(remaining)) {
      const room = Decimal.max(remaining, 0).toDecimalPlaces(
        0,
        Decimal.ROUND_DOWN,
      );
      throw new ConflictException(
        `Milestones exceed the order total (remaining: ${room.toFixed(0)})`,
      );
    }
    return amount;
  }

  /** The order's plan header, created with its first milestone and kept when the last goes. */
  private async ensurePlan(
    manager: EntityManager,
    order: LockedFinanceOrder,
    actor: AuthUserPayload,
  ): Promise<void> {
    const existing: unknown[] = await manager.query(
      `SELECT 1 FROM order_payment_plans WHERE order_id = $1 AND is_deleted = false`,
      [order.id],
    );
    if (existing.length > 0) return;
    await manager.query(
      `INSERT INTO order_payment_plans
         (order_id, order_code, customer_name, project_name, order_total, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $6)`,
      [
        order.id,
        order.code,
        order.customerName,
        order.projectName,
        order.total,
        actor.userId,
      ],
    );
  }
}
