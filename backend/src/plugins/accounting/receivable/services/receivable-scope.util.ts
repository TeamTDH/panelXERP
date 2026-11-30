import type { FinanceScope } from '@plugins/sales/_shared/ports/order-finance.port';
import type { OrderProductionPort } from '@plugins/sales/_shared/ports/order-production.port';
import type { DataScope } from '@shared/services/data-scope.service';

/**
 * Which sales orders a data scope reaches for accounting: every order for `all` and `material`,
 * the orders whose current owner is the actor for `ownSales`, none for any other scope.
 */
export function financeScopeOf(
  scope: DataScope,
  actor: { userId: number },
): FinanceScope {
  switch (scope) {
    case 'all':
    case 'material':
      return { kind: 'all' };
    case 'ownSales':
      return { kind: 'owner', userId: actor.userId };
    case 'assignedEngineer':
    case 'assignedTechnician':
      return { kind: 'none' };
  }
}

/**
 * The same reach as a SQL condition on the caller's own order id column (`plan.order_id`),
 * with its parameters numbered from `nextParameter`. The owner is read from the order's request
 * at query time, so a reassigned order leaves its former owner at once.
 */
export function orderScopeSql(
  scope: DataScope,
  actor: { userId: number },
  orders: OrderProductionPort,
  column: string,
  nextParameter = 1,
): { sql: string; params: unknown[] } {
  const reach = financeScopeOf(scope, actor);
  switch (reach.kind) {
    case 'all':
      return { sql: 'TRUE', params: [] };
    case 'owner':
      return orders.ownerScopeCondition(column, actor, nextParameter);
    case 'none':
      return { sql: 'FALSE', params: [] };
  }
}
