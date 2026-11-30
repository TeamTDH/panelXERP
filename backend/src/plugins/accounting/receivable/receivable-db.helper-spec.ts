import { randomBytes, randomUUID } from 'crypto';

import {
  type CanActivate,
  type ExecutionContext,
  type INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';

import { RolesGuard } from '@kernel/core/auth/guards/roles.guard';
import { seededRolePermissions } from '@kernel/core/database/seeds/seed-roles';

import { DataScopeService } from '@shared/services/data-scope.service';

import { ReceivableController } from '@plugins/accounting/receivable/receivable.controller';
import { CustomerCollectionService } from '@plugins/accounting/receivable/services/customer-collection.service';
import { CustomerInvoiceService } from '@plugins/accounting/receivable/services/customer-invoice.service';
import { PaymentMilestoneService } from '@plugins/accounting/receivable/services/payment-milestone.service';
import { ReceivableAccess } from '@plugins/accounting/receivable/services/receivable-access.service';
import { ReceivableQueryService } from '@plugins/accounting/receivable/services/receivable-query.service';
import { OrderFinancePort } from '@plugins/sales/_shared/ports/order-finance.port';
import { orderMaterialFixture } from '@plugins/sales/_shared/ports/order-material-fixture.helper-spec';
import { OrderMaterialReadPort } from '@plugins/sales/_shared/ports/order-material-read.port';
import { OrderProductionPort } from '@plugins/sales/_shared/ports/order-production.port';

import type { App } from 'supertest/types';

/**
 * Wiring shared by the receivable specs that run against the real Postgres of the compose
 * stack. An unreachable database fails the suite; `SKIP_DB_SPECS=1` is the one explicit
 * opt-out, and then jest reports these as skipped. Needs the seeded demo accounts and the
 * migrated tables. Named `*.helper-spec.ts` so the production build leaves it out and jest
 * does not run it as a test.
 */
export const describeWithDatabase =
  process.env.SKIP_DB_SPECS === '1' ? describe.skip : describe;

/** The seeded accounts the specs act as, with the role whose seeded permissions they hold. */
export const ACTORS = {
  accountant: { username: 'accountant_a', role: 'accountant' },
  director: { username: 'director', role: 'director' },
  admin: { username: 'admin', role: 'admin' },
  salesA: { username: 'sales_a', role: 'sales' },
  salesB: { username: 'sales_b', role: 'sales' },
  salesMgr: { username: 'sales_mgr', role: 'salesManager' },
  engineer: { username: 'engineer_a', role: 'engineer' },
  engineeringLead: { username: 'eng_lead', role: 'engineeringLead' },
  purchasing: { username: 'purchasing', role: 'purchasing' },
  storekeeper: { username: 'storekeeper', role: 'storekeeper' },
  productionManager: {
    username: 'production_manager',
    role: 'productionManager',
  },
  technician: { username: 'technician_a', role: 'technician' },
  qcInspector: { username: 'qc_a', role: 'qcInspector' },
} as const;

export type ReceivableActor = keyof typeof ACTORS;

export const ACTOR_NAMES = Object.keys(ACTORS) as ReceivableActor[];

export interface ActorIdentity {
  userId: number;
  role: string;
  permissions: string[];
}

/** Stands in for the JWT guard: the actor travels in a header instead of a token. */
export class HeaderAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context
      .switchToHttp()
      .getRequest<{ headers: Record<string, string>; user?: unknown }>();
    req.user = JSON.parse(req.headers['x-test-actor']) as unknown;
    return true;
  }
}

export interface MilestoneRow {
  id: number;
  name: string;
  percent: string | null;
  amount: string;
  due_date: string;
  is_deleted: boolean;
}

export interface VoidableRow {
  id: number;
  voided_at: Date | null;
  voided_by: number | null;
  void_reason: string | null;
}

export interface ReceivableHarness {
  dataSource: DataSource;
  app: INestApplication<App>;
  /** An order of a fresh request owned by the named account, with this total (whole dong). */
  newOrder(spec?: {
    total?: number | string;
    status?: string;
    owner?: string;
  }): Promise<number>;
  setOrderStatus(orderId: number, status: string): Promise<void>;
  post(orderId: number, body: object, as?: ReceivableActor): request.Test;
  patch(id: number, body: object, as?: ReceivableActor): request.Test;
  del(id: number, as?: ReceivableActor): request.Test;
  /** A milestone of the order, written through the API as the accountant; asserts the 201. */
  milestone(orderId: number, body: object): Promise<{ id: number }>;
  /** Every milestone row of the order, deleted ones included, by id. */
  rows(orderId: number): Promise<MilestoneRow[]>;
  planRows(orderId: number): Promise<
    Array<{
      order_code: string;
      customer_name: string;
      project_name: string | null;
      order_total: string;
    }>
  >;
  /** An invoice number no other suite uses: numbers are unique across every order. */
  no(base: string): string;
  /** A valid invoice body; the number and the rest can be overridden. */
  invoiceBody(amount: number, extra?: object): Record<string, unknown>;
  /** A valid collection body with a fresh request id, dated after the invoice date used here. */
  collectionBody(amount: number, extra?: object): Record<string, unknown>;
  invoice(
    milestoneId: number,
    body: object,
    as?: ReceivableActor,
  ): request.Test;
  collect(
    milestoneId: number,
    body: object,
    as?: ReceivableActor,
  ): request.Test;
  voidInvoice(id: number, body?: object, as?: ReceivableActor): request.Test;
  voidCollection(id: number, body?: object, as?: ReceivableActor): request.Test;
  /** An order with one milestone of `amount` and, when `invoiced` is given, one invoice of it. */
  funded(spec: {
    amount: number;
    invoiced?: number;
    status?: string;
    owner?: string;
  }): Promise<{
    orderId: number;
    milestoneId: number;
    invoiceId: number | null;
  }>;
  /** Σ of the live (non-void) invoices and collections of the milestone, as numeric text. */
  sums(milestoneId: number): Promise<{ invoiced: string; collected: string }>;
  /** Every invoice and collection row of the milestone, voided ones included. */
  children(milestoneId: number): Promise<{
    invoices: VoidableRow[];
    collections: VoidableRow[];
  }>;
  /** Lets an actor use a permission its role lacks, for the length of `run`. */
  /** GET of a path under /accounting, as an actor. */
  read(path: string, as?: ReceivableActor): request.Test;
  /**
   * An order whose project carries `project` (so a search finds exactly it), with the given
   * milestones: each may be invoiced in full and collected in part.
   */
  scheduled(spec: {
    total: number;
    project: string;
    owner?: string;
    status?: string;
    milestones: Array<{
      amount: number;
      dueDate: string;
      invoiced?: number;
      collected?: number;
    }>;
  }): Promise<{
    orderId: number;
    milestoneIds: number[];
    invoiceIds: number[];
    collectionIds: number[];
  }>;
  /** An order with no milestone, its project set to `project`. */
  unscheduled(spec: {
    total?: number;
    project: string;
    owner?: string;
    status?: string;
  }): Promise<number>;
  /** A token no other test uses, for the project name a search then finds. */
  token(label: string): string;
  /** Makes `username` the current owner of the order's request. */
  reassign(orderId: number, username: string): Promise<void>;
  /** Soft-deletes the order's request, so the order can no longer be read back through sales. */
  hideRequest(orderId: number): Promise<void>;
  /** The user id of a seeded actor. */
  actorId(as: ReceivableActor): number;
  withGrant<T>(
    as: ReceivableActor,
    permission: string,
    run: () => Promise<T>,
  ): Promise<T>;
  close(): Promise<void>;
}

export async function openReceivableHarness(): Promise<ReceivableHarness> {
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

  const fixture = orderMaterialFixture(dataSource);
  const orderIds: number[] = [];
  const tag = `T${randomBytes(4).toString('hex')}`;
  let invoiceSeq = 0;

  const actors = {} as Record<ReceivableActor, ActorIdentity>;
  for (const [name, spec] of Object.entries(ACTORS)) {
    actors[name as ReceivableActor] = {
      userId: await fixture.userId(spec.username),
      role: spec.role,
      permissions: seededRolePermissions(spec.role) ?? [],
    };
  }
  const http = (as: ReceivableActor) => ({
    'x-test-actor': JSON.stringify(actors[as]),
  });

  const moduleRef = await Test.createTestingModule({
    controllers: [ReceivableController],
    providers: [
      PaymentMilestoneService,
      CustomerInvoiceService,
      CustomerCollectionService,
      ReceivableAccess,
      OrderFinancePort,
      OrderProductionPort,
      OrderMaterialReadPort,
      ReceivableQueryService,
      DataScopeService,
      { provide: DataSource, useValue: dataSource },
      { provide: APP_GUARD, useClass: HeaderAuthGuard },
      { provide: APP_GUARD, useClass: RolesGuard },
    ],
  }).compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await app.init();

  const harness: ReceivableHarness = {
    dataSource,
    app,
    async newOrder({ total = 1_000_000, status, owner } = {}) {
      const orderId = await fixture.createOrder({
        ownerUsername: owner ?? 'sales_a',
        status,
        panels: [{ tag: 'MSB-01', quantity: 1, bomLines: [] }],
      });
      orderIds.push(orderId);
      await dataSource.query(
        `UPDATE sales_orders SET total = $2 WHERE id = $1`,
        [orderId, String(total)],
      );
      return orderId;
    },
    async setOrderStatus(orderId, status) {
      await dataSource.query(
        `UPDATE sales_orders SET status = $2 WHERE id = $1`,
        [orderId, status],
      );
    },
    post: (orderId, body, as = 'accountant') =>
      request(app.getHttpServer())
        .post(`/accounting/orders/${orderId}/milestones`)
        .set(http(as))
        .send(body),
    patch: (id, body, as = 'accountant') =>
      request(app.getHttpServer())
        .patch(`/accounting/milestones/${id}`)
        .set(http(as))
        .send(body),
    del: (id, as = 'accountant') =>
      request(app.getHttpServer())
        .delete(`/accounting/milestones/${id}`)
        .set(http(as)),
    async milestone(orderId, body) {
      const res = await harness.post(orderId, body).expect(201);
      return { id: (res.body as { id: number }).id };
    },
    rows: (orderId) =>
      dataSource.query(
        `SELECT id, name, percent::text AS percent, amount::text AS amount,
                due_date::text AS due_date, is_deleted
           FROM payment_milestones WHERE order_id = $1 ORDER BY id`,
        [orderId],
      ),
    planRows: (orderId) =>
      dataSource.query(
        `SELECT order_code, customer_name, project_name, order_total::text AS order_total
           FROM order_payment_plans WHERE order_id = $1`,
        [orderId],
      ),
    no: (base) => `${tag}-${base}`,
    invoiceBody: (amount, extra = {}) => ({
      invoiceNo: harness.no(`INV-${++invoiceSeq}`),
      invoiceDate: '2026-01-15',
      amount,
      ...extra,
    }),
    collectionBody: (amount, extra = {}) => ({
      clientRequestId: randomUUID(),
      collectedDate: '2026-02-01',
      amount,
      method: 'bank_transfer',
      ...extra,
    }),
    invoice: (milestoneId, body, as = 'accountant') =>
      request(app.getHttpServer())
        .post(`/accounting/milestones/${milestoneId}/invoices`)
        .set(http(as))
        .send(body),
    collect: (milestoneId, body, as = 'accountant') =>
      request(app.getHttpServer())
        .post(`/accounting/milestones/${milestoneId}/collections`)
        .set(http(as))
        .send(body),
    voidInvoice: (id, body = { reason: 'Wrong number' }, as = 'accountant') =>
      request(app.getHttpServer())
        .post(`/accounting/invoices/${id}/void`)
        .set(http(as))
        .send(body),
    voidCollection: (
      id,
      body = { reason: 'Wrong amount' },
      as = 'accountant',
    ) =>
      request(app.getHttpServer())
        .post(`/accounting/collections/${id}/void`)
        .set(http(as))
        .send(body),
    async funded({ amount, invoiced, status, owner }) {
      const orderId = await harness.newOrder({ total: amount, status, owner });
      const milestone = await harness.milestone(orderId, {
        name: 'Đợt 1',
        amount,
        dueDate: '2031-06-30',
      });
      if (!invoiced) {
        return { orderId, milestoneId: milestone.id, invoiceId: null };
      }
      const res = await harness
        .invoice(
          milestone.id,
          harness.invoiceBody(invoiced, {
            invoiceNo: harness.no(`INV-M${milestone.id}`),
          }),
        )
        .expect(201);
      return {
        orderId,
        milestoneId: milestone.id,
        invoiceId: (res.body as { id: number }).id,
      };
    },
    async sums(milestoneId) {
      const [row]: Array<{ invoiced: string; collected: string }> =
        await dataSource.query(
          `SELECT
             (SELECT COALESCE(SUM(amount), 0)::text FROM customer_invoices
               WHERE milestone_id = $1 AND voided_at IS NULL AND is_deleted = false) AS invoiced,
             (SELECT COALESCE(SUM(amount), 0)::text FROM customer_collections
               WHERE milestone_id = $1 AND voided_at IS NULL AND is_deleted = false) AS collected`,
          [milestoneId],
        );
      return row;
    },
    async children(milestoneId) {
      return {
        invoices: await dataSource.query(
          `SELECT id, voided_at, voided_by, void_reason FROM customer_invoices
            WHERE milestone_id = $1 ORDER BY id`,
          [milestoneId],
        ),
        collections: await dataSource.query(
          `SELECT id, voided_at, voided_by, void_reason FROM customer_collections
            WHERE milestone_id = $1 ORDER BY id`,
          [milestoneId],
        ),
      };
    },
    actorId: (as) => actors[as].userId,
    read: (path, as = 'accountant') =>
      request(app.getHttpServer()).get(`/accounting/${path}`).set(http(as)),
    token: (label) => `${tag}-${label}-${++invoiceSeq}`,
    async unscheduled({ total = 1_000_000, project, owner, status }) {
      const orderId = await harness.newOrder({ total, owner, status });
      await dataSource.query(
        `UPDATE sales_orders SET project_name = $2 WHERE id = $1`,
        [orderId, project],
      );
      return orderId;
    },
    async scheduled({ total, project, owner, status, milestones }) {
      const orderId = await harness.unscheduled({
        total,
        project,
        owner,
        status,
      });
      const ids = {
        orderId,
        milestoneIds: [] as number[],
        invoiceIds: [] as number[],
        collectionIds: [] as number[],
      };
      for (const [index, spec] of milestones.entries()) {
        const milestone = await harness.milestone(orderId, {
          name: `Đợt ${index + 1}`,
          amount: spec.amount,
          dueDate: spec.dueDate,
        });
        ids.milestoneIds.push(milestone.id);
        if (!spec.invoiced) continue;
        const invoice = await harness
          .invoice(
            milestone.id,
            harness.invoiceBody(spec.invoiced, {
              invoiceNo: harness.no(`INV-M${milestone.id}`),
            }),
          )
          .expect(201);
        ids.invoiceIds.push((invoice.body as { id: number }).id);
        if (!spec.collected) continue;
        const collection = await harness
          .collect(milestone.id, harness.collectionBody(spec.collected))
          .expect(201);
        ids.collectionIds.push((collection.body as { id: number }).id);
      }
      return ids;
    },
    async reassign(orderId, username) {
      await dataSource.query(
        `UPDATE sales_requests SET sales_owner_id = (SELECT id FROM users WHERE username = $2)
          WHERE id = (SELECT request_id FROM sales_orders WHERE id = $1)`,
        [orderId, username],
      );
    },
    async hideRequest(orderId) {
      await dataSource.query(
        `UPDATE sales_requests SET is_deleted = true
          WHERE id = (SELECT request_id FROM sales_orders WHERE id = $1)`,
        [orderId],
      );
    },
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
          `DELETE FROM customer_collections WHERE order_id = ANY($1)`,
          [orderIds],
        );
        await dataSource.query(
          `DELETE FROM customer_invoices WHERE order_id = ANY($1)`,
          [orderIds],
        );
        await dataSource.query(
          `DELETE FROM payment_milestones WHERE order_id = ANY($1)`,
          [orderIds],
        );
        await dataSource.query(
          `DELETE FROM order_payment_plans WHERE order_id = ANY($1)`,
          [orderIds],
        );
      }
      await fixture.cleanup();
      await dataSource.destroy();
    },
  };
  return harness;
}
