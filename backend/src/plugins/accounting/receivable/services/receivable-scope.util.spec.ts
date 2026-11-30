import {
  financeScopeOf,
  orderScopeSql,
} from '@plugins/accounting/receivable/services/receivable-scope.util';
import { OrderProductionPort } from '@plugins/sales/_shared/ports/order-production.port';

import type { DataScope } from '@shared/services/data-scope.service';

const orders = new OrderProductionPort();
const actor = { userId: 42 };

describe('receivable scope', () => {
  it.each<[DataScope, string]>([
    ['all', 'all'],
    ['material', 'all'],
    ['ownSales', 'owner'],
    ['assignedEngineer', 'none'],
    ['assignedTechnician', 'none'],
  ])('reaches %s as %s for the order port', (scope, kind) => {
    expect(financeScopeOf(scope, actor).kind).toBe(kind);
  });

  it('names the actor as the owner for ownSales', () => {
    expect(financeScopeOf('ownSales', actor)).toEqual({
      kind: 'owner',
      userId: 42,
    });
  });

  it.each<DataScope>(['all', 'material'])(
    'adds no condition for %s',
    (scope) => {
      expect(orderScopeSql(scope, actor, orders, 'plan.order_id')).toEqual({
        sql: 'TRUE',
        params: [],
      });
    },
  );

  it.each<DataScope>(['assignedEngineer', 'assignedTechnician'])(
    'matches nothing for %s',
    (scope) => {
      expect(orderScopeSql(scope, actor, orders, 'plan.order_id')).toEqual({
        sql: 'FALSE',
        params: [],
      });
    },
  );

  it('reads the current owner in SQL for ownSales, numbering its parameter from the caller', () => {
    const condition = orderScopeSql(
      'ownSales',
      actor,
      orders,
      'plan.order_id',
      3,
    );

    expect(condition.params).toEqual([42]);
    expect(condition.sql).toContain('plan.order_id IN');
    expect(condition.sql).toContain('r.sales_owner_id = $3');
    expect(condition.sql).toContain('sales_requests');
  });

  it('refuses a column that is not a plain reference', () => {
    expect(() =>
      orderScopeSql('ownSales', actor, orders, 'x; DROP TABLE users'),
    ).toThrow(/Invalid order column/);
  });
});
