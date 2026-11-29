import { Injectable } from '@nestjs/common';

import type { EntityManager } from 'typeorm';

/** The order as accounting sees it while it holds the order row. */
export interface LockedFinanceOrder {
  id: number;
  code: string;
  status: string;
  /** `numeric(18,2)` text, so no float touches money. */
  total: string;
  customerName: string;
  projectName: string | null;
}

type RawRow = Record<string, unknown>;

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
      `SELECT o.id, o.code, o.status, o.total::text AS total,
              o.customer_name, o.project_name
         FROM sales_orders o
        WHERE o.id = $1 AND o.is_deleted = false
        FOR UPDATE OF o`,
      [orderId],
    );
    if (!order) return null;
    return {
      id: Number(order.id),
      code: String(order.code),
      status: String(order.status),
      total: String(order.total),
      customerName: String(order.customer_name),
      projectName:
        typeof order.project_name === 'string' ? order.project_name : null,
    };
  }
}
