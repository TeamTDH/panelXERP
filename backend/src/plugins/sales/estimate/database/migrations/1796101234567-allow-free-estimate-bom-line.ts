import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A free-hand BOM line is a material the engineer typed in that is not in the catalog, so it has
 * no `item_id`. The code stays NOT NULL: a free-hand line stores an empty one. The quotation and
 * order copies of a line already allow a null `item_id`, so nothing else changes.
 */
export class AllowFreeEstimateBomLine1796101234567 implements MigrationInterface {
  name = 'AllowFreeEstimateBomLine1796101234567';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE sales_estimate_bom_lines ALTER COLUMN item_id DROP NOT NULL
    `);
  }

  /** Fails while a free-hand line exists: those rows have no item to restore. */
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE sales_estimate_bom_lines ALTER COLUMN item_id SET NOT NULL
    `);
  }
}
