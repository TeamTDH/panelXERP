import { Injectable } from '@nestjs/common';

import type { EntityManager } from 'typeorm';

/** The purchase order as accounting sees it while it holds the order header. */
export interface LockedPayableOrder {
  id: number;
  code: string;
  status: string;
  supplierId: number;
  supplierName: string;
  /** Whole-dong `numeric(18,0)` text, so no float touches money. */
  total: string;
  createdBy: number | null;
}

type RawRow = Record<string, unknown>;

/**
 * How accounting reads a purchase order without knowing the inventory tables, on the caller's
 * manager. It never writes: the order's status stays with the purchase-order flows.
 */
@Injectable()
export class PurchaseOrderFinancePort {
  /**
   * The order header `FOR UPDATE` for the rest of the transaction, or null when it does not
   * exist or is deleted. The first lock of every accounting write on a purchase order, the same
   * row every purchase-order write locks first.
   */
  async lockForPayable(
    manager: EntityManager,
    purchaseOrderId: number,
  ): Promise<LockedPayableOrder | null> {
    const [order]: RawRow[] = await manager.query(
      `SELECT po.id, po.code, po.status, po.supplier_id, s.name AS supplier_name,
              po.total::text AS total, po.created_by
         FROM purchase_orders po
         JOIN suppliers s ON s.id = po.supplier_id
        WHERE po.id = $1 AND po.is_deleted = false
        FOR UPDATE OF po`,
      [purchaseOrderId],
    );
    if (!order) return null;
    return {
      id: Number(order.id),
      code: String(order.code),
      status: String(order.status),
      supplierId: Number(order.supplier_id),
      supplierName: String(order.supplier_name),
      total: String(order.total),
      createdBy: order.created_by === null ? null : Number(order.created_by),
    };
  }
}
