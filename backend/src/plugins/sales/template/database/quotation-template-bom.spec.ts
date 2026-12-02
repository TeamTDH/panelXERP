import { ITEM_GROUPS } from '@plugins/catalog/item/enums/item-group.enum';
import {
  BOM_ITEMS,
  BOM_TEMPLATES,
} from '@plugins/sales/template/database/quotation-template-bom-data';
import {
  connectScratchDataSource,
  inScratchSchema,
} from '@plugins/sales/template/database/quotation-template-scratch.helper-spec';
import { SEED_TEMPLATES } from '@plugins/sales/template/database/quotation-template-seed-data';
import { insertBomTemplates } from '@plugins/sales/template/database/seed-quotation-templates';

import type { DataSource, QueryRunner } from 'typeorm';

const describeWithDatabase =
  process.env.SKIP_DB_SPECS === '1' ? describe.skip : describe;

describe('bill-of-materials template data', () => {
  it('has unique template codes that continue after the reference templates', () => {
    const codes = [...SEED_TEMPLATES, ...BOM_TEMPLATES].map((t) => t.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('has unique names, since one template stands for one kind of cabinet', () => {
    const names = BOM_TEMPLATES.map((t) => t.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });

  it('fits the columns, names only seeded items and has positive quantities', () => {
    const known = new Set(Object.keys(BOM_ITEMS).map((c) => c.toLowerCase()));
    for (const template of BOM_TEMPLATES) {
      expect(template.name.length).toBeLessThanOrEqual(255);
      for (const panel of template.panels) {
        expect(panel.tag.length).toBeLessThanOrEqual(50);
        const lineCodes = panel.lines.map(([code]) => code.toLowerCase());
        expect(new Set(lineCodes).size).toBe(lineCodes.length);
        for (const [code, quantity] of panel.lines) {
          expect(known).toContain(code.toLowerCase());
          expect(quantity).toBeGreaterThan(0);
        }
      }
    }
    const itemCodes = Object.keys(BOM_ITEMS).map((c) => c.toLowerCase());
    expect(new Set(itemCodes).size).toBe(itemCodes.length);
    for (const [code, item] of Object.entries(BOM_ITEMS)) {
      expect(ITEM_GROUPS).toContain(item.group);
      expect(code.length).toBeLessThanOrEqual(64);
      expect(item.unit.length).toBeLessThanOrEqual(20);
    }
  });
});

describeWithDatabase('seed bill-of-materials templates (real Postgres)', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await connectScratchDataSource();
  });

  afterAll(async () => {
    await dataSource?.destroy();
  });

  const count = async (runner: QueryRunner, table: string): Promise<number> =>
    Number(
      (
        (await runner.query(`SELECT COUNT(*) AS n FROM ${table}`)) as Array<{
          n: string;
        }>
      )[0].n,
    );

  it('seeds every template with its lines and adds nothing on a second run', async () => {
    await inScratchSchema(dataSource, async (runner) => {
      await insertBomTemplates(runner.manager);

      expect(await count(runner, 'quotation_templates')).toBe(
        BOM_TEMPLATES.length,
      );
      const lines = BOM_TEMPLATES.flatMap((t) => t.panels).reduce(
        (sum, panel) => sum + panel.lines.length,
        0,
      );
      expect(await count(runner, 'quotation_template_lines')).toBe(lines);

      const afterFirst = [
        await count(runner, 'items'),
        await count(runner, 'quotation_template_lines'),
      ];
      await insertBomTemplates(runner.manager);
      expect([
        await count(runner, 'items'),
        await count(runner, 'quotation_template_lines'),
      ]).toEqual(afterFirst);
    });
  });
});
