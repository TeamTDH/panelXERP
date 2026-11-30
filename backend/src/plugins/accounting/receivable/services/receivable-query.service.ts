import { Injectable, NotFoundException } from '@nestjs/common';
import { Decimal } from 'decimal.js';
import { DataSource } from 'typeorm';

import { matchesPermission } from '@kernel/core/auth/utils/permission-match.util';

import { paginate, type PaginatedResult } from '@shared/dto/pagination.dto';
import { DataScopeService } from '@shared/services/data-scope.service';
import { escapeLikePattern } from '@shared/utils/typeorm-search.util';

import {
  RECEIVABLE_PAGE_LIMIT_DEFAULT,
  ReceivableFilterDto,
} from '@plugins/accounting/receivable/dto/receivable-filter.dto';
import { RECEIVABLE_MANAGE } from '@plugins/accounting/receivable/permissions/receivable.permissions';
import {
  ORDER_NOT_FOUND,
  ReceivableAccess,
} from '@plugins/accounting/receivable/services/receivable-access.service';
import {
  financeScopeOf,
  orderScopeSql,
} from '@plugins/accounting/receivable/services/receivable-scope.util';
import {
  milestoneState,
  withoutManagerKeys,
  type CollectionView,
  type InvoiceView,
  type MilestonePageView,
  type OrderPaymentPage,
  type ReceivableListRow,
} from '@plugins/accounting/receivable/services/receivable-views';
import { vnToday } from '@plugins/production/_shared/utils/vn-today.util';
import { OrderFinancePort } from '@plugins/sales/_shared/ports/order-finance.port';
import { OrderMaterialReadPort } from '@plugins/sales/_shared/ports/order-material-read.port';
import { OrderProductionPort } from '@plugins/sales/_shared/ports/order-production.port';

import type { AuthUserPayload } from '@kernel/core/auth/decorators/auth.decorators';

/** Days ahead of today that still count as upcoming. */
export const UPCOMING_WINDOW_DAYS = 3;

type RawRow = Record<string, unknown>;

const text = (value: unknown): string =>
  typeof value === 'string' ? value : String(value);
const textOrNull = (value: unknown): string | null =>
  value === null || value === undefined ? null : text(value);
const stamp = (value: unknown): string | null =>
  value instanceof Date ? value.toISOString() : textOrNull(value);
const money = (value: Decimal.Value): number => new Decimal(value).toNumber();

/** Calendar date arithmetic on a `YYYY-MM-DD` text, in UTC so no zone shifts it. */
function addDays(date: string, days: number): string {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

/**
 * Reads of the receivables: one order's payment page and the customer-debt list. Figures come
 * from live (non-void, non-deleted) rows only. Scope is applied in SQL on the order's current
 * owner, so an order outside it answers 404 and a list never holds one.
 */
@Injectable()
export class ReceivableQueryService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly dataScope: DataScopeService,
    private readonly access: ReceivableAccess,
    private readonly finance: OrderFinancePort,
    private readonly orderRead: OrderMaterialReadPort,
    private readonly orders: OrderProductionPort,
  ) {}

  async getOrder(
    orderId: number,
    actor: AuthUserPayload,
  ): Promise<OrderPaymentPage> {
    const canManage = matchesPermission(
      actor.permissions ?? [],
      RECEIVABLE_MANAGE,
    );
    // One snapshot, so the figures and the rows they sum cannot disagree.
    return this.dataSource.transaction('REPEATABLE READ', async (manager) => {
      const header = await this.finance.getHeader(manager, orderId);
      if (!header) throw new NotFoundException(ORDER_NOT_FOUND);
      await this.access.assertOrderVisible(manager, actor, orderId);

      const [plan]: RawRow[] = await manager.query(
        `SELECT id, order_code, customer_name, project_name, order_total::text AS order_total
           FROM order_payment_plans WHERE order_id = $1 AND is_deleted = false`,
        [orderId],
      );
      const milestoneRows: RawRow[] = await manager.query(
        `SELECT id, name, percent::text AS percent, amount::text AS amount,
                due_date::text AS due_date
           FROM payment_milestones
          WHERE order_id = $1 AND is_deleted = false ORDER BY due_date, id`,
        [orderId],
      );
      const invoiceRows: RawRow[] = await manager.query(
        `SELECT id, milestone_id, invoice_no, invoice_date::text AS invoice_date,
                amount::text AS amount, voided_at, void_reason
           FROM customer_invoices
          WHERE order_id = $1 AND is_deleted = false ORDER BY id`,
        [orderId],
      );
      const collectionRows: RawRow[] = await manager.query(
        `SELECT id, milestone_id, collected_date::text AS collected_date,
                amount::text AS amount, method, note, voided_at, void_reason
           FROM customer_collections
          WHERE order_id = $1 AND is_deleted = false ORDER BY id`,
        [orderId],
      );

      let scheduled = new Decimal(0);
      let invoicedTotal = new Decimal(0);
      let collectedTotal = new Decimal(0);
      const milestones = milestoneRows.map((row): MilestonePageView => {
        const milestoneId = Number(row.id);
        const amount = new Decimal(text(row.amount));
        const own = <T extends RawRow>(rows: T[]) =>
          rows.filter((child) => Number(child.milestone_id) === milestoneId);
        const invoices = own(invoiceRows);
        const collections = own(collectionRows);
        const live = (child: RawRow) => child.voided_at === null;
        const invoiced = invoices
          .filter(live)
          .reduce((sum, child) => sum.plus(text(child.amount)), new Decimal(0));
        const collected = collections
          .filter(live)
          .reduce((sum, child) => sum.plus(text(child.amount)), new Decimal(0));
        scheduled = scheduled.plus(amount);
        invoicedTotal = invoicedTotal.plus(invoiced);
        collectedTotal = collectedTotal.plus(collected);
        return {
          id: milestoneId,
          name: text(row.name),
          percent: row.percent === null ? null : Number(row.percent),
          amount: money(amount),
          dueDate: text(row.due_date),
          invoiced: money(invoiced),
          collected: money(collected),
          toCollect: money(amount.minus(collected)),
          state: milestoneState(amount, collected),
          invoices: invoices.map((child) => this.invoiceView(child, canManage)),
          collections: collections.map((child) =>
            this.collectionView(child, canManage),
          ),
        };
      });

      const total = new Decimal(header.total);
      return {
        order: {
          id: header.id,
          code: header.code,
          status: header.status,
          customerName: header.customerName,
          projectName: header.projectName,
          total: money(total),
        },
        plan: plan
          ? {
              id: Number(plan.id),
              orderCode: text(plan.order_code),
              customerName: text(plan.customer_name),
              projectName: textOrNull(plan.project_name),
              orderTotal: money(text(plan.order_total)),
            }
          : null,
        summary: {
          scheduled: money(scheduled),
          unscheduled: money(total.minus(scheduled)),
          invoiced: money(invoicedTotal),
          collected: money(collectedTotal),
          receivable: money(invoicedTotal.minus(collectedTotal)),
          toCollect: money(scheduled.minus(collectedTotal)),
        },
        milestones,
      };
    });
  }

  async list(
    filter: ReceivableFilterDto,
    actor: AuthUserPayload,
  ): Promise<PaginatedResult<ReceivableListRow>> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? RECEIVABLE_PAGE_LIMIT_DEFAULT;
    const skip = (page - 1) * limit;
    const read = (from: number, size: number) =>
      (filter.planned ?? 'yes') === 'yes'
        ? this.listPlanned(filter, actor, from, size)
        : this.listUnplanned(filter, actor, from, size);
    const { rows, count: counted } = await read(skip, limit);
    // A page past the last has no row to carry the total, so ask the first page for it.
    const count =
      rows.length === 0 && skip > 0 ? (await read(0, 1)).count : counted;
    return paginate(rows, count, page, limit);
  }

  /** Orders with at least one live milestone, figured from accounting's own tables. */
  private async listPlanned(
    filter: ReceivableFilterDto,
    actor: AuthUserPayload,
    skip: number,
    take: number,
  ): Promise<{ rows: ReceivableListRow[]; count: number }> {
    const scope = orderScopeSql(
      this.dataScope.scopeOf(actor),
      actor,
      this.orders,
      'plan.order_id',
    );
    const params: unknown[] = [...scope.params];
    const bind = (value: unknown) => {
      params.push(value);
      return `$${params.length}`;
    };
    const today = vnToday();
    const todayDate = `${bind(today)}::date`;

    const where = ['plan.is_deleted = false', `(${scope.sql})`];
    const search = filter.search?.trim();
    if (search) {
      const pattern = bind(`%${escapeLikePattern(search)}%`);
      where.push(`(erp_unaccent(plan.order_code) ILIKE erp_unaccent(${pattern})
          OR erp_unaccent(plan.customer_name) ILIKE erp_unaccent(${pattern})
          OR erp_unaccent(COALESCE(plan.project_name, '')) ILIKE erp_unaccent(${pattern}))`);
    }
    const stillOwed = 'ms.amount > ms.collected';
    const overdue = `${stillOwed} AND ms.due_date < ${todayDate}`;
    // Bound only where it is used: an unused parameter has no type for the server to infer.
    const upcomingCondition = () =>
      `${stillOwed} AND ms.due_date >= ${todayDate} AND ms.due_date <= ${bind(addDays(today, UPCOMING_WINDOW_DAYS))}::date`;
    const having: string[] = [];
    const balance = filter.balance ?? 'open';
    if (balance === 'open') having.push('SUM(ms.amount - ms.collected) > 0');
    if (balance === 'settled') having.push('SUM(ms.amount - ms.collected) = 0');
    if (filter.dueState === 'overdue') having.push(`BOOL_OR(${overdue})`);
    if (filter.dueState === 'upcoming') {
      having.push(`BOOL_OR(${upcomingCondition()})`);
    }
    const take$ = bind(take);
    const skip$ = bind(skip);

    const found: RawRow[] = await this.dataSource.query(
      `WITH ms AS (
         SELECT m.order_id, m.amount, m.due_date,
                COALESCE(i.total, 0) AS invoiced, COALESCE(c.total, 0) AS collected
           FROM payment_milestones m
           LEFT JOIN (SELECT milestone_id, SUM(amount) AS total FROM customer_invoices
                       WHERE voided_at IS NULL AND is_deleted = false
                       GROUP BY milestone_id) i ON i.milestone_id = m.id
           LEFT JOIN (SELECT milestone_id, SUM(amount) AS total FROM customer_collections
                       WHERE voided_at IS NULL AND is_deleted = false
                       GROUP BY milestone_id) c ON c.milestone_id = m.id
          WHERE m.is_deleted = false
       )
       SELECT plan.id, plan.order_id, plan.order_code, plan.customer_name, plan.project_name,
              plan.order_total::text AS order_total,
              SUM(ms.amount)::text AS scheduled,
              SUM(ms.invoiced)::text AS invoiced,
              SUM(ms.collected)::text AS collected,
              (MIN(ms.due_date) FILTER (WHERE ${stillOwed}))::text AS next_due_date,
              COALESCE(SUM(ms.amount - ms.collected) FILTER (WHERE ${overdue}), 0)::text AS overdue_amount,
              COALESCE(BOOL_OR(${overdue}), false) AS has_overdue,
              COUNT(*) OVER () AS total_rows
         FROM order_payment_plans plan
         JOIN ms ON ms.order_id = plan.order_id
        WHERE ${where.join(' AND ')}
        GROUP BY plan.id
       ${having.length > 0 ? `HAVING ${having.join(' AND ')}` : ''}
        ORDER BY has_overdue DESC, next_due_date ASC NULLS LAST, plan.id ASC
        LIMIT ${take$} OFFSET ${skip$}`,
      params,
    );

    const live = await this.orderRead.getOrders(
      this.dataSource.manager,
      found.map((row) => Number(row.order_id)),
    );
    return {
      rows: found.map((row): ReceivableListRow => {
        const header = live.get(Number(row.order_id));
        const orderTotal = new Decimal(text(row.order_total));
        const scheduled = new Decimal(text(row.scheduled));
        const invoiced = new Decimal(text(row.invoiced));
        const collected = new Decimal(text(row.collected));
        return {
          orderId: Number(row.order_id),
          orderCode: text(row.order_code),
          customerName: text(row.customer_name),
          projectName: textOrNull(row.project_name),
          status: header?.status ?? null,
          salesOwnerName: header?.salesOwnerName ?? null,
          orderTotal: money(orderTotal),
          scheduled: money(scheduled),
          unscheduled: money(orderTotal.minus(scheduled)),
          invoiced: money(invoiced),
          collected: money(collected),
          receivable: money(invoiced.minus(collected)),
          toCollect: money(scheduled.minus(collected)),
          nextDueDate: textOrNull(row.next_due_date),
          overdueAmount: money(text(row.overdue_amount)),
        };
      }),
      count: found.length > 0 ? Number(found[0].total_rows) : 0,
    };
  }

  /** Orders with no live milestone yet, so an accountant can open them and start a schedule. */
  private async listUnplanned(
    filter: ReceivableFilterDto,
    actor: AuthUserPayload,
    skip: number,
    take: number,
  ): Promise<{ rows: ReceivableListRow[]; count: number }> {
    const manager = this.dataSource.manager;
    const planned: Array<{ order_id: number }> = await manager.query(
      `SELECT DISTINCT order_id FROM payment_milestones WHERE is_deleted = false`,
    );
    const { rows, count } = await this.finance.listUnplanned(
      manager,
      {
        search: filter.search,
        excludeOrderIds: planned.map((row) => row.order_id),
        skip,
        take,
      },
      financeScopeOf(this.dataScope.scopeOf(actor), actor),
    );
    return {
      rows: rows.map((order) => ({
        orderId: order.id,
        orderCode: order.code,
        customerName: order.customerName,
        projectName: order.projectName,
        status: order.status,
        salesOwnerName: order.salesOwnerName,
        orderTotal: money(order.total),
        scheduled: 0,
        unscheduled: money(order.total),
        invoiced: 0,
        collected: 0,
        receivable: 0,
        toCollect: 0,
        nextDueDate: null,
        overdueAmount: 0,
      })),
      count,
    };
  }

  private invoiceView(row: RawRow, canManage: boolean): InvoiceView {
    const view: InvoiceView = {
      id: Number(row.id),
      invoiceNo: text(row.invoice_no),
      invoiceDate: text(row.invoice_date),
      amount: money(text(row.amount)),
      voidedAt: stamp(row.voided_at),
      voidReason: textOrNull(row.void_reason),
    };
    return canManage ? view : withoutManagerKeys(view, ['voidReason']);
  }

  private collectionView(row: RawRow, canManage: boolean): CollectionView {
    const view: CollectionView = {
      id: Number(row.id),
      collectedDate: text(row.collected_date),
      amount: money(text(row.amount)),
      method: text(row.method),
      voidedAt: stamp(row.voided_at),
      note: textOrNull(row.note),
      voidReason: textOrNull(row.void_reason),
    };
    return canManage ? view : withoutManagerKeys(view, ['note', 'voidReason']);
  }
}
