import { PayableModule } from '@plugins/accounting/payable/payable.module';
import { payablePermissions } from '@plugins/accounting/payable/permissions/payable.permissions';
import { receivablePermissions } from '@plugins/accounting/receivable/permissions/receivable.permissions';
import { ReceivableModule } from '@plugins/accounting/receivable/receivable.module';

import type { ErpFeature } from '@kernel/platform/features/feature.contract';

export const RECEIVABLE_FEATURE: ErpFeature = {
  key: 'receivable',
  plugin: 'accounting',
  module: ReceivableModule,
  permissions: receivablePermissions,
};

export const PAYABLE_FEATURE: ErpFeature = {
  key: 'payable',
  plugin: 'accounting',
  module: PayableModule,
  permissions: payablePermissions,
};

/** Accounting feature catalog — a feature left out of ENABLED_FEATURES loses its routes and migrations. */
export const ACCOUNTING_FEATURES: ErpFeature[] = [
  RECEIVABLE_FEATURE,
  PAYABLE_FEATURE,
];
