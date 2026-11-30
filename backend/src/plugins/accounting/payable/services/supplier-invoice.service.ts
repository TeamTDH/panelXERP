import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Decimal } from 'decimal.js';
import { DataSource, type EntityManager } from 'typeorm';

import { isPostgresUniqueViolation } from '@shared/utils/db-error.util';

import { INVOICEABLE_PURCHASE_ORDER_STATUSES } from '@plugins/accounting/payable/constants/payable.constant';
import { CreateSupplierInvoiceDto } from '@plugins/accounting/payable/dto/supplier-invoice.dto';
import { VoidEntryDto } from '@plugins/accounting/receivable/dto/customer-balance.dto';
import { assertNotFuture } from '@plugins/accounting/receivable/services/milestone-figures';
import {
  PurchaseOrderFinancePort,
  type LockedPayableOrder,
} from '@plugins/inventory/_shared/ports/purchase-order-finance.port';

import type { AuthUserPayload } from '@kernel/core/auth/decorators/auth.decorators';

export const PURCHASE_ORDER_NOT_FOUND = 'Purchase order not found';
export const SUPPLIER_INVOICE_NOT_FOUND = 'Supplier invoice not found';
const DUPLICATE_NUMBER = 'Supplier invoice number already recorded';

export interface SupplierInvoiceView {
  id: number;
  purchaseOrderId: number;
  supplierId: number;
  invoiceNo: string;
  invoiceDate: string;
  dueDate: string | null;
  amount: number;
  voidedAt: string | null;
}

interface InvoiceRow {
  id: number;
  purchaseOrderId: number;
  supplierId: number;
  invoiceNo: string;
  invoiceDate: string;
  dueDate: string | null;
  amount: string;
  voidedAt: string | null;
}

const RETURNING = `RETURNING id, purchase_order_id AS "purchaseOrderId", supplier_id AS "supplierId",
  invoice_no AS "invoiceNo", invoice_date::text AS "invoiceDate", due_date::text AS "dueDate",
  amount::text AS amount, voided_at AS "voidedAt"`;

const toView = (row: InvoiceRow): SupplierInvoiceView => ({
  ...row,
  amount: Number(row.amount),
});

/**
 * Writes of the supplier invoices of a purchase order. Every one takes the order header first
 * and decides on what it reads after that: a create refuses an order that is not approved or
 * later, or is cancelled (409); a void is allowed on any status.
 */
@Injectable()
export class SupplierInvoiceService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly orders: PurchaseOrderFinancePort,
  ) {}

  async create(
    purchaseOrderId: number,
    dto: CreateSupplierInvoiceDto,
    actor: AuthUserPayload,
  ): Promise<SupplierInvoiceView> {
    assertNotFuture(dto.invoiceDate, 'Invoice date');
    if (dto.dueDate !== undefined && dto.dueDate < dto.invoiceDate) {
      throw new BadRequestException(
        'Due date must not be before the invoice date.',
      );
    }
    return this.dataSource.transaction(async (manager) => {
      const order = await this.lockOrder(
        manager,
        purchaseOrderId,
        PURCHASE_ORDER_NOT_FOUND,
      );
      this.assertInvoiceable(order);
      await this.assertNumberFree(manager, order.supplierId, dto.invoiceNo);
      const invoiced = await this.invoicedOf(manager, purchaseOrderId);
      const remaining = new Decimal(order.total).minus(invoiced);
      if (new Decimal(dto.amount).gt(remaining)) {
        throw new ConflictException(
          `Invoices exceed the purchase order total (remaining: ${remaining.toFixed(0)})`,
        );
      }
      try {
        const [row]: InvoiceRow[] = await manager.query(
          `INSERT INTO supplier_invoices
             (purchase_order_id, supplier_id, invoice_no, invoice_date, due_date, amount,
              created_by, updated_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $7) ${RETURNING}`,
          [
            purchaseOrderId,
            order.supplierId,
            dto.invoiceNo,
            dto.invoiceDate,
            dto.dueDate ?? null,
            new Decimal(dto.amount).toFixed(0),
            actor.userId,
          ],
        );
        return toView(row);
      } catch (error: unknown) {
        // Another purchase order of the same supplier took the number between the check and
        // the insert; this order's lock does not cover it.
        if (isPostgresUniqueViolation(error)) {
          throw new ConflictException(DUPLICATE_NUMBER);
        }
        throw error;
      }
    });
  }

  /** A void keeps the row and takes it out of every sum; allowed on any purchase order status, once. */
  async voidInvoice(
    id: number,
    dto: VoidEntryDto,
    actor: AuthUserPayload,
  ): Promise<SupplierInvoiceView> {
    const [located]: Array<{ purchase_order_id: number }> =
      await this.dataSource.query(
        `SELECT purchase_order_id FROM supplier_invoices
          WHERE id = $1 AND is_deleted = false`,
        [id],
      );
    if (!located) throw new NotFoundException(SUPPLIER_INVOICE_NOT_FOUND);
    return this.dataSource.transaction(async (manager) => {
      await this.lockOrder(
        manager,
        located.purchase_order_id,
        SUPPLIER_INVOICE_NOT_FOUND,
      );
      const [invoice]: Array<{ voided_at: Date | null }> = await manager.query(
        `SELECT voided_at FROM supplier_invoices
          WHERE id = $1 AND is_deleted = false FOR UPDATE`,
        [id],
      );
      if (!invoice) throw new NotFoundException(SUPPLIER_INVOICE_NOT_FOUND);
      if (invoice.voided_at) {
        throw new ConflictException('The supplier invoice is already void.');
      }
      const [updated]: [InvoiceRow[], number] = await manager.query(
        `UPDATE supplier_invoices
            SET voided_at = NOW(), voided_by = $2, void_reason = $3,
                updated_by = $2, updated_at = NOW()
          WHERE id = $1 ${RETURNING}`,
        [id, actor.userId, dto.reason],
      );
      return toView(updated[0]);
    });
  }

  /** The order header `FOR UPDATE`; a missing order answers 404 with the route's own message. */
  private async lockOrder(
    manager: EntityManager,
    purchaseOrderId: number,
    notFound: string,
  ): Promise<LockedPayableOrder> {
    const order = await this.orders.lockForPayable(manager, purchaseOrderId);
    if (!order) throw new NotFoundException(notFound);
    return order;
  }

  private assertInvoiceable(order: LockedPayableOrder): void {
    if (!INVOICEABLE_PURCHASE_ORDER_STATUSES.includes(order.status)) {
      throw new ConflictException(
        `Purchase order ${order.code} is ${order.status} and takes no supplier invoice.`,
      );
    }
  }

  /** A live, non-void invoice of this supplier with the number (any case) refuses a new one. */
  private async assertNumberFree(
    manager: EntityManager,
    supplierId: number,
    invoiceNo: string,
  ): Promise<void> {
    const rows: unknown[] = await manager.query(
      `SELECT 1 FROM supplier_invoices
        WHERE supplier_id = $1 AND lower(invoice_no) = lower($2)
          AND voided_at IS NULL AND is_deleted = false`,
      [supplierId, invoiceNo],
    );
    if (rows.length > 0) throw new ConflictException(DUPLICATE_NUMBER);
  }

  /** Σ of the live invoices of the order, read after its header is held. */
  private async invoicedOf(
    manager: EntityManager,
    purchaseOrderId: number,
  ): Promise<Decimal> {
    const [row]: Array<{ invoiced: string }> = await manager.query(
      `SELECT COALESCE(SUM(amount), 0)::text AS invoiced FROM supplier_invoices
        WHERE purchase_order_id = $1 AND voided_at IS NULL AND is_deleted = false`,
      [purchaseOrderId],
    );
    return new Decimal(row.invoiced);
  }
}
