import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Who marked a BOM line as reviewed, and when. The name is copied like the line's item name, so
 * reading a revision needs no account lookup. All three are null on a line nobody reviewed.
 */
export class AddEstimateLineReview1797072000000 implements MigrationInterface {
  name = 'AddEstimateLineReview1797072000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE sales_estimate_bom_lines
        ADD COLUMN IF NOT EXISTS reviewed_by INT,
        ADD COLUMN IF NOT EXISTS reviewed_by_name VARCHAR(255),
        ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE sales_estimate_bom_lines
        DROP COLUMN IF EXISTS reviewed_by,
        DROP COLUMN IF EXISTS reviewed_by_name,
        DROP COLUMN IF EXISTS reviewed_at
    `);
  }
}
