import { BadRequestException } from '@nestjs/common';
import { Decimal } from 'decimal.js';

import { vnToday } from '@plugins/production/_shared/utils/vn-today.util';

import type { EntityManager } from 'typeorm';

/** What a milestone has invoiced and collected, from live (non-void) rows only. */
export interface MilestoneFigures {
  invoiced: Decimal;
  collected: Decimal;
  /** The earliest live invoice date (YYYY-MM-DD), or null while nothing is invoiced. */
  firstInvoiceDate: string | null;
}

/** Read under the order lock (and the milestone lock), so what it reports cannot move. */
export async function milestoneFigures(
  manager: EntityManager,
  milestoneId: number,
): Promise<MilestoneFigures> {
  const [row]: Array<{
    invoiced: string;
    collected: string;
    first_invoice_date: string | null;
  }> = await manager.query(
    `SELECT
       (SELECT COALESCE(SUM(amount), 0)::text FROM customer_invoices
         WHERE milestone_id = $1 AND voided_at IS NULL AND is_deleted = false) AS invoiced,
       (SELECT COALESCE(SUM(amount), 0)::text FROM customer_collections
         WHERE milestone_id = $1 AND voided_at IS NULL AND is_deleted = false) AS collected,
       (SELECT MIN(invoice_date)::text FROM customer_invoices
         WHERE milestone_id = $1 AND voided_at IS NULL AND is_deleted = false) AS first_invoice_date`,
    [milestoneId],
  );
  return {
    invoiced: new Decimal(row.invoiced),
    collected: new Decimal(row.collected),
    firstInvoiceDate: row.first_invoice_date,
  };
}

/** 400 for a date later than today in Vietnam, never the container's UTC date. */
export function assertNotFuture(date: string, label: string): void {
  if (date > vnToday()) {
    throw new BadRequestException(`${label} must not be in the future.`);
  }
}
