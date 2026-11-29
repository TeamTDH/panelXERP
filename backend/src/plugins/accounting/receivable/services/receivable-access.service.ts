import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { DataScopeService } from '@shared/services/data-scope.service';

import {
  LockedFinanceOrder,
  OrderFinancePort,
} from '@plugins/sales/_shared/ports/order-finance.port';
import { OrderProductionPort } from '@plugins/sales/_shared/ports/order-production.port';

import type { AuthUserPayload } from '@kernel/core/auth/decorators/auth.decorators';
import type { EntityManager } from 'typeorm';

export const ORDER_NOT_FOUND = 'Order not found';

/**
 * Which orders an actor may reach: one scope condition in SQL on the order id, so an
 * order outside it answers 404 and its existence is not disclosed. `all` and `material` reach
 * every order, `ownSales` the orders the actor owns now, any other scope none.
 */
@Injectable()
export class ReceivableAccess {
  constructor(
    private readonly dataScope: DataScopeService,
    private readonly orders: OrderProductionPort,
    private readonly finance: OrderFinancePort,
  ) {}

  /**
   * The order row `FOR UPDATE`, then the actor's scope (404). Every receivable write starts here,
   * so nothing is read for a decision before the order is held. A route on an id of its own passes
   * its own message, so a hidden row and a missing one cannot be told apart.
   */
  async lockOrder(
    manager: EntityManager,
    actor: AuthUserPayload,
    orderId: number,
    notFound = ORDER_NOT_FOUND,
  ): Promise<LockedFinanceOrder> {
    const order = await this.finance.lockForFinance(manager, orderId);
    if (!order) throw new NotFoundException(notFound);
    await this.assertOrderVisible(manager, actor, orderId, notFound);
    return order;
  }

  /**
   * The milestone row `FOR NO KEY UPDATE`, taken after the order row: it conflicts with the
   * reminder job's `FOR SHARE` on the same row, so a settling write and the job never interleave.
   * Returns its amount as text, or null when it is gone. A deleted milestone is reported as
   * `deleted` so a create can refuse it while a void of an old child still goes through.
   */
  async lockMilestoneForBalance(
    manager: EntityManager,
    milestoneId: number,
  ): Promise<{ amount: string; deleted: boolean } | null> {
    const [row]: Array<{ amount: string; is_deleted: boolean }> =
      await manager.query(
        `SELECT amount::text AS amount, is_deleted FROM payment_milestones
          WHERE id = $1 FOR NO KEY UPDATE`,
        [milestoneId],
      );
    return row ? { amount: row.amount, deleted: row.is_deleted } : null;
  }

  /** 409 for a cancelled order: it takes no new accounting row. */
  assertNotCancelled(order: LockedFinanceOrder, what: string): void {
    if (order.status === 'cancelled') {
      throw new ConflictException(
        `Order ${order.code} is cancelled and takes no ${what}.`,
      );
    }
  }

  /** The order a row belongs to, which never changes; 404 with `notFound` for an unknown row. */
  async orderOf(
    manager: EntityManager,
    table: 'payment_milestones' | 'customer_invoices' | 'customer_collections',
    id: number,
    notFound: string,
  ): Promise<number> {
    const [row]: Array<{ order_id: number }> = await manager.query(
      `SELECT order_id FROM ${table} WHERE id = $1 AND is_deleted = false`,
      [id],
    );
    if (!row) throw new NotFoundException(notFound);
    return row.order_id;
  }

  /** 404 unless the order exists and the actor's scope reaches it. */
  async assertOrderVisible(
    manager: EntityManager,
    actor: AuthUserPayload,
    orderId: number,
    notFound = ORDER_NOT_FOUND,
  ): Promise<void> {
    const reach = this.reach(actor);
    const rows: unknown[] = await manager.query(
      `SELECT 1 FROM sales_orders o
        WHERE o.id = $${reach.params.length + 1} AND o.is_deleted = false AND (${reach.sql})`,
      [...reach.params, orderId],
    );
    if (rows.length === 0) throw new NotFoundException(notFound);
  }

  private reach(actor: AuthUserPayload): { sql: string; params: unknown[] } {
    switch (this.dataScope.scopeOf(actor)) {
      case 'all':
      case 'material':
        return { sql: 'TRUE', params: [] };
      case 'ownSales':
        return this.orders.ownerScopeCondition('o.id', actor, 1);
      case 'assignedEngineer':
      case 'assignedTechnician':
        return { sql: 'FALSE', params: [] };
    }
  }
}
