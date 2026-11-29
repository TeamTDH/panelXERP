import { getFeaturePermissions } from '@kernel/platform/features/feature-module.utils';

import { ACCOUNTING_FEATURES } from '@plugins/accounting/accounting.features';
import { AccountingModule } from '@plugins/accounting/accounting.module';

import type { ErpPlugin } from '@kernel/platform/plugins/plugin.contract';

export const accountingPlugin = {
  name: 'accounting',
  dependsOn: ['sales', 'inventory'],
  module: AccountingModule,
  permissions: getFeaturePermissions(ACCOUNTING_FEATURES),
} satisfies ErpPlugin;
