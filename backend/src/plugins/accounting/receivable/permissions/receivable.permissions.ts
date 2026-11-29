/** Read the payment schedule and balances of an order: accountants and sales owners. */
export const RECEIVABLE_READ = 'receivable:read' as const;
/** Write milestones, invoices and collections: accountants only, never sales. */
export const RECEIVABLE_MANAGE = 'receivable:manage' as const;

export const receivablePermissions = [
  RECEIVABLE_READ,
  RECEIVABLE_MANAGE,
] as const;
