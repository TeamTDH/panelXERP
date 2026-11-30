export const SUPPLIER_INVOICE_NO_MAX = 50;

/** The purchase order statuses that can take a supplier invoice: approved or later, never cancelled. */
export const INVOICEABLE_PURCHASE_ORDER_STATUSES: readonly string[] = [
  'approved',
  'partially_received',
  'received',
  'closed',
];
