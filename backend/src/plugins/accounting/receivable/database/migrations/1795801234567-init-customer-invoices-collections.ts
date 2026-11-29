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
 * The customer invoices issued and the collections received against a payment milestone.
 *
 * - Rows are append-only: a mistake is voided (`voided_at/by`, `void_reason`), never edited or
 *   deleted, and a voided row leaves every sum.
 * - `order_id` carries no foreign key: the sales order is locked by its own writers through the
 *   sales port. The keys to `payment_milestones` are the accounting module's own.
 * - An invoice number is unique among live, non-void invoices, compared case-insensitively;
 *   a voided number can be used again. The index backs the check the service makes under the
 *   order lock.
 * - `client_request_id` makes a collection retry idempotent; the index backs the lookup the
 *   service makes under the milestone lock.
 */
export class InitCustomerInvoicesCollections1795801234567 implements MigrationInterface {
  name = 'InitCustomerInvoicesCollections1795801234567';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS customer_invoices (
        id SERIAL PRIMARY KEY,
        milestone_id INT NOT NULL REFERENCES payment_milestones(id),
        order_id INT NOT NULL,
        invoice_no VARCHAR(50) NOT NULL,
        invoice_date DATE NOT NULL,
        amount NUMERIC(18,0) NOT NULL CHECK (amount > 0),
        voided_at TIMESTAMPTZ,
        voided_by INT REFERENCES users(id),
        void_reason VARCHAR(1000),${AUDIT_COLUMNS}
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_customer_invoices_live_number
        ON customer_invoices (lower(invoice_no))
        WHERE voided_at IS NULL AND is_deleted = false
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_customer_invoices_milestone
        ON customer_invoices (milestone_id)
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS customer_collections (
        id SERIAL PRIMARY KEY,
        milestone_id INT NOT NULL REFERENCES payment_milestones(id),
        order_id INT NOT NULL,
        client_request_id UUID NOT NULL,
        collected_date DATE NOT NULL,
        amount NUMERIC(18,0) NOT NULL CHECK (amount > 0),
        method VARCHAR(20) NOT NULL
          CHECK (method IN ('cash', 'bank_transfer', 'other')),
        note VARCHAR(1000),
        voided_at TIMESTAMPTZ,
        voided_by INT REFERENCES users(id),
        void_reason VARCHAR(1000),${AUDIT_COLUMNS}
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_customer_collections_request
        ON customer_collections (client_request_id) WHERE is_deleted = false
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_customer_collections_milestone
        ON customer_collections (milestone_id)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS customer_collections`);
    await queryRunner.query(`DROP TABLE IF EXISTS customer_invoices`);
  }
}
