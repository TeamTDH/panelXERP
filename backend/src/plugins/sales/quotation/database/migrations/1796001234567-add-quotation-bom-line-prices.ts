import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The cost of each material of a quotation panel, copied from the estimate with the rest of the
 * line. Versions made before this migration are filled from the estimate revision they were
 * built on (same panel tag, same catalog item); a row that finds no match keeps a null price.
 */
export class AddQuotationBomLinePrices1796001234567 implements MigrationInterface {
  name = 'AddQuotationBomLinePrices1796001234567';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE sales_quotation_bom_lines
        ADD COLUMN IF NOT EXISTS unit_cost NUMERIC(18,2),
        ADD COLUMN IF NOT EXISTS amount NUMERIC(18,2)
    `);
    await queryRunner.query(`
      UPDATE sales_quotation_bom_lines qb
         SET unit_cost = eb.unit_cost, amount = eb.amount
        FROM sales_quotation_lines ql
        JOIN sales_quotation_versions qv ON qv.id = ql.version_id
        JOIN sales_estimate_panels ep
          ON ep.revision_id = qv.estimate_revision_id AND lower(ep.tag) = lower(ql.tag)
        JOIN sales_estimate_bom_lines eb ON eb.panel_id = ep.id
       WHERE ql.id = qb.line_id
         AND eb.item_id = qb.item_id
         AND qb.unit_cost IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE sales_quotation_bom_lines
        DROP COLUMN IF EXISTS amount,
        DROP COLUMN IF EXISTS unit_cost
    `);
  }
}
