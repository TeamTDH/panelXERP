import type { Decimal } from 'decimal.js';

export type MilestoneState = 'unpaid' | 'partial' | 'paid';

export interface InvoiceView {
  id: number;
  invoiceNo: string;
  invoiceDate: string;
  amount: number;
  voidedAt: string | null;
  /** Absent for a caller without `receivable:manage`. */
  voidReason?: string | null;
}

export interface CollectionView {
  id: number;
  collectedDate: string;
  amount: number;
  method: string;
  voidedAt: string | null;
  /** Absent for a caller without `receivable:manage`. */
  note?: string | null;
  /** Absent for a caller without `receivable:manage`. */
  voidReason?: string | null;
}

export interface MilestonePageView {
  id: number;
  name: string;
  percent: number | null;
  amount: number;
  dueDate: string;
  invoiced: number;
  collected: number;
  toCollect: number;
  state: MilestoneState;
  invoices: InvoiceView[];
  collections: CollectionView[];
}

export interface OrderSummaryView {
  scheduled: number;
  unscheduled: number;
  invoiced: number;
  collected: number;
  receivable: number;
  toCollect: number;
}

export interface OrderPaymentPage {
  order: {
    id: number;
    code: string;
    status: string;
    customerName: string;
    projectName: string | null;
    total: number;
  };
  plan: {
    id: number;
    orderCode: string;
    customerName: string;
    projectName: string | null;
    orderTotal: number;
  } | null;
  summary: OrderSummaryView;
  milestones: MilestonePageView[];
}

export interface ReceivableListRow {
  orderId: number;
  orderCode: string;
  customerName: string;
  projectName: string | null;
  /** The live status; null when the order could not be read back. */
  status: string | null;
  salesOwnerName: string | null;
  orderTotal: number;
  scheduled: number;
  unscheduled: number;
  invoiced: number;
  collected: number;
  receivable: number;
  toCollect: number;
  nextDueDate: string | null;
  overdueAmount: number;
}

/** paid when everything is collected, partial when some is, else unpaid. */
export function milestoneState(
  amount: Decimal,
  collected: Decimal,
): MilestoneState {
  if (collected.gte(amount)) return 'paid';
  return collected.gt(0) ? 'partial' : 'unpaid';
}

/**
 * Drops the keys a caller without `receivable:manage` may not read: the note of a collection
 * and the void reason of an invoice or collection. The keys are left out, not set to null.
 */
export function withoutManagerKeys<T extends object>(
  row: T,
  keys: ReadonlyArray<keyof T>,
): T {
  const shaped = { ...row };
  for (const key of keys) delete shaped[key];
  return shaped;
}
