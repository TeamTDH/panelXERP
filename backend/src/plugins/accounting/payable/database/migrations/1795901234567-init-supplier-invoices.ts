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
 * The invoices a supplier issued against a purchase order, entered by hand.
 *
 * - Rows are append-only: a mistake is voided (`voided_at/by`, `void_reason`), never edited or
 *   deleted, and a voided row leaves every sum.
 * - `purchase_order_id` and `supplier_id` carry no foreign key: the order is locked by its own
 *   writers through the inventory port, and a key share on it from here would stand in the
 *   global lock order. `supplier_id` is copied from the locked order, never from a request.
 * - An invoice number is unique per supplier among live, non-void invoices, compared
 *   case-insensitively; a voided number can be used again. The index backs the check the service
 *   makes under the order lock.
 */
export class InitSupplierInvoices1795901234567 implements MigrationInterface {
  name = 'InitSupplierInvoices1795901234567';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS supplier_invoices (
        id SERIAL PRIMARY KEY,
        purchase_order_id INT NOT NULL,
        supplier_id INT NOT NULL,
        invoice_no VARCHAR(50) NOT NULL,
        invoice_date DATE NOT NULL,
        due_date DATE,
        amount NUMERIC(18,0) NOT NULL CHECK (amount > 0),
        voided_at TIMESTAMPTZ,
        voided_by INT REFERENCES users(id),
        void_reason VARCHAR(1000),
        CHECK (due_date IS NULL OR due_date >= invoice_date),${AUDIT_COLUMNS}
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_supplier_invoices_live_number
        ON supplier_invoices (supplier_id, lower(invoice_no))
        WHERE voided_at IS NULL AND is_deleted = false
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_supplier_invoices_purchase_order
        ON supplier_invoices (purchase_order_id)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS supplier_invoices`);
  }
}
