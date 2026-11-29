import type { MigrationInterface, QueryRunner } from 'typeorm';

const AUDIT_COLUMNS = `
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_by INT REFERENCES users(id),
        updated_by INT REFERENCES users(id),
        deleted_at TIMESTAMPTZ,
        deleted_by INT REFERENCES users(id),
        is_deleted BOOLEAN NOT NULL DEFAULT false`;

/**
 * The payment schedule of a sales order: one header per order and its milestones.
 *
 * - `order_id` carries no foreign key: the sales order is locked by its own writers through the
 *   sales port, and a key share on it from here would stand in the global lock order.
 * - The header snapshots what the order never changes after conversion (code, customer,
 *   project, total), so accounting lists run in its own tables.
 * - Money is whole dong; a milestone is soft-deleted, never hard-deleted.
 */
export class InitPaymentMilestones1795707902734 implements MigrationInterface {
  name = 'InitPaymentMilestones1795707902734';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS order_payment_plans (
        id SERIAL PRIMARY KEY,
        order_id INT NOT NULL,
        order_code VARCHAR(30) NOT NULL,
        customer_name VARCHAR(255) NOT NULL,
        project_name VARCHAR(255),
        order_total NUMERIC(18,2) NOT NULL,${AUDIT_COLUMNS}
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_order_payment_plans_order
        ON order_payment_plans (order_id) WHERE is_deleted = false
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS payment_milestones (
        id SERIAL PRIMARY KEY,
        order_id INT NOT NULL,
        name VARCHAR(200) NOT NULL,
        percent NUMERIC(5,2) CHECK (percent IS NULL OR (percent > 0 AND percent <= 100)),
        amount NUMERIC(18,0) NOT NULL CHECK (amount > 0),
        due_date DATE NOT NULL,${AUDIT_COLUMNS}
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_payment_milestones_order
        ON payment_milestones (order_id) WHERE is_deleted = false
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS payment_milestones`);
    await queryRunner.query(`DROP TABLE IF EXISTS order_payment_plans`);
  }
}
