/** Read what is owed to suppliers: accountants, the director and admin only. */
export const PAYABLE_READ = 'payable:read' as const;
/** Record and void supplier invoices and payments. */
export const PAYABLE_MANAGE = 'payable:manage' as const;

export const payablePermissions = [PAYABLE_READ, PAYABLE_MANAGE] as const;
