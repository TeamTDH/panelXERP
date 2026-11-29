import { Module } from '@nestjs/common';

import { getFeatureModulesForPlugin } from '@kernel/platform/features/feature-module.utils';

import { ACCOUNTING_FEATURES } from '@plugins/accounting/accounting.features';

@Module({
  imports: [...getFeatureModulesForPlugin(ACCOUNTING_FEATURES)],
})
export class AccountingModule {}
