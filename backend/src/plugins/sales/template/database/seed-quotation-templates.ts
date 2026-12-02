import {
  BOM_ITEMS,
  BOM_TEMPLATES,
} from '@plugins/sales/template/database/quotation-template-bom-data';
import {
  SEED_ITEMS,
  SEED_TEMPLATES,
} from '@plugins/sales/template/database/quotation-template-seed-data';

import type {
  SeedItem,
  SeedTemplate,
} from '@plugins/sales/template/database/quotation-template-seed-data';
import type { DataSource, EntityManager } from 'typeorm';

/**
 * Adds the part numbers the templates name (no price) without touching an item that already
 * has the code, in any casing, then returns each item's id by lower-cased code.
 */
async function ensureItems(
  manager: EntityManager,
  seedItems: Record<string, SeedItem>,
): Promise<Map<string, number>> {
  for (const [code, seedItem] of Object.entries(seedItems)) {
    await manager.query(
      `INSERT INTO items (code, name, brand, item_group, unit)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (LOWER(code)) WHERE is_deleted = false DO NOTHING`,
      [code, seedItem.name, seedItem.brand, seedItem.group, seedItem.unit],
    );
  }
  const rows: Array<{ id: number; code: string }> = await manager.query(
    `SELECT id, LOWER(code) AS code FROM items
      WHERE is_deleted = false AND LOWER(code) = ANY($1)`,
    [Object.keys(seedItems).map((code) => code.toLowerCase())],
  );
  return new Map(rows.map((row) => [row.code, row.id]));
}

/**
 * Inserts templates. A template whose code is already live is left alone, so running it again
 * adds nothing and never undoes an edit made in the UI.
 */
async function insertTemplates(
  manager: EntityManager,
  seedItems: Record<string, SeedItem>,
  templates: SeedTemplate[],
): Promise<void> {
  const itemIds = await ensureItems(manager, seedItems);

  for (const template of templates) {
    const existing: unknown[] = await manager.query(
      `SELECT 1 FROM quotation_templates
        WHERE LOWER(code) = LOWER($1) AND is_deleted = false`,
      [template.code],
    );
    if (existing.length > 0) continue;

    const [{ id: templateId }]: Array<{ id: number }> = await manager.query(
      `INSERT INTO quotation_templates (code, name, description)
       VALUES ($1, $2, $3) RETURNING id`,
      [template.code, template.name, template.description],
    );
    for (const panel of template.panels) {
      const [{ id: panelId }]: Array<{ id: number }> = await manager.query(
        `INSERT INTO quotation_template_panels (template_id, tag, description, quantity)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [templateId, panel.tag, panel.description, panel.quantity],
      );
      for (const [code, quantity, groupLabel] of panel.lines) {
        const itemId = itemIds.get(code.toLowerCase());
        if (itemId === undefined) {
          throw new Error(`Seed item "${code}" is missing from its seed items`);
        }
        await manager.query(
          `INSERT INTO quotation_template_lines (panel_id, item_id, quantity, group_label)
           VALUES ($1, $2, $3, $4)`,
          [panelId, itemId, quantity, groupLabel ?? null],
        );
      }
    }
  }
}

/** The five reference templates transcribed from the production orders in docs/baogia. */
export function insertQuotationTemplates(
  manager: EntityManager,
): Promise<void> {
  return insertTemplates(manager, SEED_ITEMS, SEED_TEMPLATES);
}

/** The cabinets of the customer's bill-of-materials sheet (docs/3-DATA.xlsx). */
export function insertBomTemplates(manager: EntityManager): Promise<void> {
  return insertTemplates(manager, BOM_ITEMS, BOM_TEMPLATES);
}

/** Feature seed: runs only under SEED_SCOPE=all, all-or-nothing. */
export async function seedQuotationTemplates(
  dataSource: DataSource,
): Promise<void> {
  await dataSource.transaction(async (manager) => {
    await insertQuotationTemplates(manager);
    await insertBomTemplates(manager);
  });
}
