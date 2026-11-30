import { randomBytes } from 'crypto';

import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';

import { RolesGuard } from '@kernel/core/auth/guards/roles.guard';
import { seededRolePermissions } from '@kernel/core/database/seeds/seed-roles';

import { PayableController } from '@plugins/accounting/payable/payable.controller';
import { SupplierInvoiceService } from '@plugins/accounting/payable/services/supplier-invoice.service';
import {
  ACTORS,
  HeaderAuthGuard,
  type ActorIdentity,
  type ReceivableActor,
} from '@plugins/accounting/receivable/receivable-db.helper-spec';
import { PurchaseOrderFinancePort } from '@plugins/inventory/_shared/ports/purchase-order-finance.port';
import { STOCK_RECEIPT_DOCUMENT_TYPE } from '@plugins/inventory/receipt/constants/receipt.constant';

import type { App } from 'supertest/types';

export type PayableActor = ReceivableActor;

export interface InvoiceRow {
  id: number;
  supplier_id: number;
  invoice_no: string;
  due_date: string | null;
  amount: string;
  voided_at: Date | null;
  voided_by: number | null;
  void_reason: string | null;
}

export interface PayableHarness {
  dataSource: DataSource;
  app: INestApplication<App>;
  /** A supplier made for this suite, removed on close. */
  newSupplier(): Promise<number>;
  /** A purchase order of `total` whole dong in `status`, of a fresh supplier unless given. */
  newPurchaseOrder(spec?: {
    total?: number;
    status?: string;
    supplierId?: number;
  }): Promise<{ purchaseOrderId: number; supplierId: number }>;
  setStatus(purchaseOrderId: number, status: string): Promise<void>;
  /** A number no other suite uses: numbers are unique per supplier across the table. */
  no(base: string): string;
  /** A valid invoice body; the number and the rest can be overridden. */
  invoiceBody(amount: number, extra?: object): Record<string, unknown>;
  invoice(
    purchaseOrderId: number,
    body: object,
    as?: PayableActor,
  ): request.Test;
  voidInvoice(id: number, body?: object, as?: PayableActor): request.Test;
  /** An invoice written through the API as the accountant; asserts the 201. */
  recorded(
    purchaseOrderId: number,
    amount: number,
    extra?: object,
  ): Promise<number>;
  /** Every invoice row of the order, voided ones included, by id. */
  rows(purchaseOrderId: number): Promise<InvoiceRow[]>;
  /** Σ of the live (non-void) invoices of the order, as numeric text. */
  invoiced(purchaseOrderId: number): Promise<string>;
  /**
   * A goods receipt of one purchase order line as the receipt flow leaves it: the receipt, its
   * line and the stock movement it posted, written with the document type the flow uses.
   */
  addReceipt(purchaseOrderId: number): Promise<void>;
  /** Every row the receipt flow owns for the order, whole, to compare before and after. */
  receiptState(purchaseOrderId: number): Promise<{
    receipts: unknown[];
    lines: unknown[];
    movements: unknown[];
  }>;
  actorId(as: PayableActor): number;
  /** Lets an actor use a permission its role lacks, for the length of `run`. */
  withGrant<T>(
    as: PayableActor,
    permission: string,
    run: () => Promise<T>,
  ): Promise<T>;
  close(): Promise<void>;
}

/**
 * The payable controller on the real Postgres of the compose stack, with the guards and the
 * validation of the running app (unknown body fields are refused). Needs the seeded demo
 * accounts and the migrated tables. Named `*.helper-spec.ts` so the production build leaves
 * it out and jest does not run it as a test.
 */
export async function openPayableHarness(): Promise<PayableHarness> {
  const dataSource = new DataSource({
    type: 'postgres',
    url: process.env.DATABASE_URL,
    host: process.env.DB_HOST,
    port: parseInt(process.env.DB_PORT || '5432', 10),
    username: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    entities: [],
    // Race specs run many transactions at once; the default pool of 10 would queue them.
    extra: { max: 25 },
  });
  try {
    await dataSource.initialize();
  } catch (error: unknown) {
    throw new Error(
      `Postgres is unreachable (${error instanceof Error ? error.message : String(error)}). Run inside the compose backend container, or set SKIP_DB_SPECS=1 to skip these checks.`,
    );
  }

  const tag = `PY${randomBytes(4).toString('hex')}`;
  let seq = 0;
  const supplierIds: number[] = [];
  const orderIds: number[] = [];
  const receiptCodes: string[] = [];
  const itemIds: number[] = [];

  const actors = {} as Record<PayableActor, ActorIdentity>;
  for (const [name, spec] of Object.entries(ACTORS)) {
    const [user]: Array<{ id: number }> = await dataSource.query(
      `SELECT id FROM users WHERE username = $1`,
      [spec.username],
    );
    if (!user) {
      throw new Error(
        `The seeded ${spec.username} account is missing: run \`npm run seed\`.`,
      );
    }
    actors[name as PayableActor] = {
      userId: user.id,
      role: spec.role,
      permissions: seededRolePermissions(spec.role) ?? [],
    };
  }
  const http = (as: PayableActor) => ({
    'x-test-actor': JSON.stringify(actors[as]),
  });

  const moduleRef = await Test.createTestingModule({
    controllers: [PayableController],
    providers: [
      SupplierInvoiceService,
      PurchaseOrderFinancePort,
      { provide: DataSource, useValue: dataSource },
      { provide: APP_GUARD, useClass: HeaderAuthGuard },
      { provide: APP_GUARD, useClass: RolesGuard },
    ],
  }).compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  await app.init();

  const harness: PayableHarness = {
    dataSource,
    app,
    async newSupplier() {
      const [row]: Array<{ id: number }> = await dataSource.query(
        `INSERT INTO suppliers (code, name) VALUES ($1, $2) RETURNING id`,
        [`${tag}-S${++seq}`, `Nhà cung cấp ${tag} ${seq}`],
      );
      supplierIds.push(row.id);
      return row.id;
    },
    async newPurchaseOrder({
      total = 1_000,
      status = 'approved',
      supplierId,
    } = {}) {
      const supplier = supplierId ?? (await harness.newSupplier());
      const [row]: Array<{ id: number }> = await dataSource.query(
        `INSERT INTO purchase_orders
           (code, supplier_id, vat_rate, subtotal, vat_amount, total, status, created_by)
         VALUES ($1, $2, 8, $3, 0, $3, $4::purchase_order_status, $5) RETURNING id`,
        [
          `${tag}-P${++seq}`,
          supplier,
          String(total),
          status,
          actors.purchasing.userId,
        ],
      );
      orderIds.push(row.id);
      return { purchaseOrderId: row.id, supplierId: supplier };
    },
    async setStatus(purchaseOrderId, status) {
      await dataSource.query(
        `UPDATE purchase_orders SET status = $2::purchase_order_status WHERE id = $1`,
        [purchaseOrderId, status],
      );
    },
    no: (base) => `${tag}-${base}`,
    invoiceBody: (amount, extra = {}) => ({
      invoiceNo: harness.no(`HD-${++seq}`),
      invoiceDate: '2026-01-15',
      amount,
      ...extra,
    }),
    invoice: (purchaseOrderId, body, as = 'accountant') =>
      request(app.getHttpServer())
        .post(`/accounting/payables/${purchaseOrderId}/invoices`)
        .set(http(as))
        .send(body),
    voidInvoice: (id, body = { reason: 'Wrong number' }, as = 'accountant') =>
      request(app.getHttpServer())
        .post(`/accounting/supplier-invoices/${id}/void`)
        .set(http(as))
        .send(body),
    async recorded(purchaseOrderId, amount, extra = {}) {
      const res = await harness
        .invoice(purchaseOrderId, harness.invoiceBody(amount, extra))
        .expect(201);
      return (res.body as { id: number }).id;
    },
    rows: (purchaseOrderId) =>
      dataSource.query(
        `SELECT id, supplier_id, invoice_no, due_date::text AS due_date, amount::text AS amount,
                voided_at, voided_by, void_reason
           FROM supplier_invoices WHERE purchase_order_id = $1 ORDER BY id`,
        [purchaseOrderId],
      ),
    async invoiced(purchaseOrderId) {
      const [row]: Array<{ total: string }> = await dataSource.query(
        `SELECT COALESCE(SUM(amount), 0)::text AS total FROM supplier_invoices
          WHERE purchase_order_id = $1 AND voided_at IS NULL AND is_deleted = false`,
        [purchaseOrderId],
      );
      return row.total;
    },
    async addReceipt(purchaseOrderId) {
      const [item]: Array<{ id: number }> = await dataSource.query(
        `INSERT INTO items (code, name, item_group, unit)
         VALUES ($1, 'Payable spec item', 'other', 'Cái') RETURNING id`,
        [`${tag}-I${++seq}`],
      );
      itemIds.push(item.id);
      const [poLine]: Array<{ id: number }> = await dataSource.query(
        `INSERT INTO purchase_order_lines
           (purchase_order_id, line_no, item_id, item_code, item_name, item_unit,
            quantity, unit_price, amount, received_qty)
         VALUES ($1, 1, $2, 'SPEC', 'Payable spec item', 'Cái', 5, 100, 500, 5) RETURNING id`,
        [purchaseOrderId, item.id],
      );
      const code = `${tag}-R${++seq}`;
      receiptCodes.push(code);
      const [receipt]: Array<{ id: number }> = await dataSource.query(
        `INSERT INTO stock_receipts (code, purchase_order_id, note, created_by)
         VALUES ($1, $2, 'Payable spec receipt', $3) RETURNING id`,
        [code, purchaseOrderId, actors.storekeeper.userId],
      );
      const [line]: Array<{ id: number }> = await dataSource.query(
        `INSERT INTO stock_receipt_lines (receipt_id, po_line_id, item_id, quantity, unit_cost)
         VALUES ($1, $2, $3, 5, 100) RETURNING id`,
        [receipt.id, poLine.id, item.id],
      );
      await dataSource.query(
        `INSERT INTO stock_movements
           (item_id, movement_type, quantity, unit_cost, value, on_hand_after, avg_cost_after,
            document_type, document_id, document_line_id, created_by)
         VALUES ($1, 'receipt', 5, 100, 500, 5, 100, $2, $3, $4, $5)`,
        [
          item.id,
          STOCK_RECEIPT_DOCUMENT_TYPE,
          receipt.id,
          line.id,
          actors.storekeeper.userId,
        ],
      );
    },
    async receiptState(purchaseOrderId) {
      const receipts: Array<{ id: number }> = await dataSource.query(
        `SELECT * FROM stock_receipts WHERE purchase_order_id = $1 ORDER BY id`,
        [purchaseOrderId],
      );
      const ids = receipts.map((receipt) => receipt.id);
      return {
        receipts,
        lines: await dataSource.query(
          `SELECT * FROM stock_receipt_lines WHERE receipt_id = ANY($1::int[]) ORDER BY id`,
          [ids],
        ),
        movements: await dataSource.query(
          `SELECT * FROM stock_movements
            WHERE document_type = $1 AND document_id = ANY($2::int[]) ORDER BY id`,
          [STOCK_RECEIPT_DOCUMENT_TYPE, ids],
        ),
      };
    },
    actorId: (as) => actors[as].userId,
    async withGrant(as, permission, run) {
      const actor = actors[as];
      const before = actor.permissions;
      actor.permissions = [...before, permission];
      try {
        return await run();
      } finally {
        actor.permissions = before;
      }
    },
    async close() {
      await app.close();
      if (orderIds.length > 0) {
        await dataSource.query(
          `DELETE FROM supplier_invoices WHERE purchase_order_id = ANY($1)`,
          [orderIds],
        );
        await dataSource.query(
          `DELETE FROM stock_movements WHERE document_type = $1 AND document_id IN
             (SELECT id FROM stock_receipts WHERE code = ANY($2))`,
          [STOCK_RECEIPT_DOCUMENT_TYPE, receiptCodes],
        );
        await dataSource.query(
          `DELETE FROM stock_receipts WHERE code = ANY($1)`,
          [receiptCodes],
        );
        await dataSource.query(
          `DELETE FROM purchase_orders WHERE id = ANY($1)`,
          [orderIds],
        );
      }
      if (itemIds.length > 0) {
        await dataSource.query(`DELETE FROM items WHERE id = ANY($1)`, [
          itemIds,
        ]);
      }
      if (supplierIds.length > 0) {
        await dataSource.query(`DELETE FROM suppliers WHERE id = ANY($1)`, [
          supplierIds,
        ]);
      }
      await dataSource.destroy();
    },
  };
  return harness;
}
