import { getFeatureMigrationGlobs } from '@kernel/platform/features/enabled-features';
import {
  PLUGIN_CATALOG,
  getAllPluginPermissions,
  validatePluginDependencies,
} from '@kernel/platform/plugins/enabled-plugins';

import { accountingPlugin } from '@plugins/accounting/accounting.plugin';
import {
  describeWithDatabase,
  openReceivableHarness,
} from '@plugins/accounting/receivable/receivable-db.helper-spec';

describe('accounting plugin registration', () => {
  it('declares receivable:read and receivable:manage', () => {
    expect(getAllPluginPermissions()).toEqual(
      expect.arrayContaining(['receivable:read', 'receivable:manage']),
    );
  });

  it('declares payable:read and payable:manage', () => {
    expect(getAllPluginPermissions()).toEqual(
      expect.arrayContaining(['payable:read', 'payable:manage']),
    );
  });

  it('registers the payable migrations in the feature catalog', () => {
    expect(getFeatureMigrationGlobs('src')).toContain(
      'src/plugins/accounting/payable/database/migrations/*.ts',
    );
  });

  it('registers the receivable migrations in the feature catalog', () => {
    expect(getFeatureMigrationGlobs('src')).toContain(
      'src/plugins/accounting/receivable/database/migrations/*.ts',
    );
  });

  it('is registered after the plugins it depends on, and passes with only sales, inventory and what they need', () => {
    const names = PLUGIN_CATALOG.map((plugin) => plugin.name);
    expect(names.indexOf('accounting')).toBeGreaterThan(
      Math.max(names.indexOf('sales'), names.indexOf('inventory')),
    );
    const subset = PLUGIN_CATALOG.filter((plugin) =>
      ['crm', 'catalog', 'sales', 'inventory', 'accounting'].includes(
        plugin.name,
      ),
    );
    expect(subset).toContain(accountingPlugin);
    expect(() => validatePluginDependencies(subset)).not.toThrow();
    expect(() =>
      validatePluginDependencies(
        subset.filter((plugin) => plugin.name !== 'inventory'),
      ),
    ).toThrow(/depends on "inventory"/);
  });
});

describeWithDatabase('accounting migration (real Postgres)', () => {
  it('has created the plan and milestone tables', async () => {
    const d = await openReceivableHarness();
    try {
      const [row]: Array<{ plans: string | null; milestones: string | null }> =
        await d.dataSource.query(
          `SELECT to_regclass('order_payment_plans')::text AS plans,
                  to_regclass('payment_milestones')::text AS milestones`,
        );
      expect(row).toEqual({
        plans: 'order_payment_plans',
        milestones: 'payment_milestones',
      });
    } finally {
      await d.close();
    }
  });

  it('has created the supplier invoice table', async () => {
    const d = await openReceivableHarness();
    try {
      const [row]: Array<{ invoices: string | null }> =
        await d.dataSource.query(
          `SELECT to_regclass('supplier_invoices')::text AS invoices`,
        );
      expect(row.invoices).toBe('supplier_invoices');
    } finally {
      await d.close();
    }
  });
});
