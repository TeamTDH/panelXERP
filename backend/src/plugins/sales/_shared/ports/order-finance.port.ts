import { Injectable } from '@nestjs/common';

import { escapeLikePattern } from '@shared/utils/typeorm-search.util';

import type { EntityManager } from 'typeorm';

/** The order as accounting sees it. */
export interface LockedFinanceOrder {
  id: number;
  code: string;
  status: string;
  /** `numeric(18,2)` text, so no float touches money. */
  total: string;
  customerName: string;
  projectName: string | null;
}

/** Which orders a caller reaches: all, those a user owns now, or none. */
export type FinanceScope =
  { kind: 'all' } | { kind: 'owner'; userId: number } | { kind: 'none' };

/** An order still to be scheduled, with its current owner's name. */
export interface UnplannedOrder extends LockedFinanceOrder {
  salesOwnerName: string | null;
}

export interface UnplannedFilter {
  search?: string;
  /** Orders to leave out: the ones that already have a live payment milestone. */
  excludeOrderIds: readonly number[];
  skip: number;
  take: number;
}

type RawRow = Record<string, unknown>;

/** The statuses that can still take a payment schedule: everything but a cancelled order. */
const SCHEDULABLE_STATUSES = [
  'open',
  'in_production',
  'delivered',
  'completed',
];

const HEADER_COLUMNS = `o.id, o.code, o.status, o.total::text AS total,
              o.customer_name, o.project_name`;

const toHeader = (order: RawRow): LockedFinanceOrder => ({
  id: Number(order.id),
  code: String(order.code),
  status: String(order.status),
  total: String(order.total),
  customerName: String(order.customer_name),
  projectName:
    typeof order.project_name === 'string' ? order.project_name : null,
});

/**
 * How accounting reads a sales order without knowing the sales tables, on the caller's manager.
 * It never writes: the order's status stays with sales and production.
 */
@Injectable()
export class OrderFinancePort {
  /**
   * The order row `FOR UPDATE` for the rest of the transaction, or null when it does not exist.
   * The first lock of every accounting write on an order, the same one production takes first.
   */
  async lockForFinance(
    manager: EntityManager,
    orderId: number,
  ): Promise<LockedFinanceOrder | null> {
    const [order]: RawRow[] = await manager.query(
      `SELECT ${HEADER_COLUMNS}
         FROM sales_orders o
        WHERE o.id = $1 AND o.is_deleted = false
        FOR UPDATE OF o`,
      [orderId],
    );
    return order ? toHeader(order) : null;
  }

  /** The same header without a lock, or null when the order does not exist. */
  async getHeader(
    manager: EntityManager,
    orderId: number,
  ): Promise<LockedFinanceOrder | null> {
    const [order]: RawRow[] = await manager.query(
      `SELECT ${HEADER_COLUMNS}
         FROM sales_orders o
        WHERE o.id = $1 AND o.is_deleted = false`,
      [orderId],
    );
    return order ? toHeader(order) : null;
  }

  /**
   * A page of the orders that can still take a schedule (not cancelled), newest first, within
   * the caller's reach, leaving out `excludeOrderIds`. The owner of `owner` scope is read from
   * the order's request now, never from a copy.
   */
  async listUnplanned(
    manager: EntityManager,
    filter: UnplannedFilter,
    scope: FinanceScope,
  ): Promise<{ rows: UnplannedOrder[]; count: number }> {
    if (scope.kind === 'none') return { rows: [], count: 0 };
    const params: unknown[] = [
      SCHEDULABLE_STATUSES,
      [...filter.excludeOrderIds],
    ];
    const conditions = [
      'o.is_deleted = false',
      'o.status = ANY($1::text[])',
      'o.id <> ALL($2::int[])',
    ];
    if (scope.kind === 'owner') {
      params.push(scope.userId);
      conditions.push(`r.sales_owner_id = $${params.length}`);
    }
    const search = filter.search?.trim();
    if (search) {
      params.push(`%${escapeLikePattern(search)}%`);
      const p = `$${params.length}`;
      conditions.push(`(erp_unaccent(o.code) ILIKE erp_unaccent(${p})
          OR erp_unaccent(o.customer_name) ILIKE erp_unaccent(${p})
          OR erp_unaccent(COALESCE(o.project_name, '')) ILIKE erp_unaccent(${p}))`);
    }
    params.push(filter.take, filter.skip);
    const rows: RawRow[] = await manager.query(
      `SELECT ${HEADER_COLUMNS}, u.full_name AS sales_owner_name,
              COUNT(*) OVER () AS total_rows
         FROM sales_orders o
         LEFT JOIN sales_requests r ON r.id = o.request_id AND r.is_deleted = false
         LEFT JOIN users u ON u.id = r.sales_owner_id
        WHERE ${conditions.join(' AND ')}
        ORDER BY o.created_at DESC, o.id DESC
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return {
      rows: rows.map((row) => ({
        ...toHeader(row),
        salesOwnerName:
          typeof row.sales_owner_name === 'string'
            ? row.sales_owner_name
            : null,
      })),
      count: rows.length > 0 ? Number(rows[0].total_rows) : 0,
    };
  }
}
