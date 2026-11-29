import { Injectable, NotFoundException } from '@nestjs/common';

import { DataScopeService } from '@shared/services/data-scope.service';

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
  ) {}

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
