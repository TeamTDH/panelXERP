import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The colors an engineer gives to cells of a BOM line, `{ "<column>": "<color>" }`. They live on
 * the line so they go with it and are copied with it when an estimate is revised. The columns
 * and colors the API accepts are a fixed set, so the database holds no CHECK on the content.
 */
export class AddEstimateCellColors1796819078624 implements MigrationInterface {
  name = 'AddEstimateCellColors1796819078624';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE sales_estimate_bom_lines
        ADD COLUMN IF NOT EXISTS cell_colors JSONB NOT NULL DEFAULT '{}'::jsonb
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE sales_estimate_bom_lines DROP COLUMN IF EXISTS cell_colors
    `);
  }
}
