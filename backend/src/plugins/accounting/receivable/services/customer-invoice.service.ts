import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Decimal } from 'decimal.js';
import { DataSource, type EntityManager } from 'typeorm';

import { isPostgresUniqueViolation } from '@shared/utils/db-error.util';

import {
  CreateCustomerInvoiceDto,
  VoidEntryDto,
} from '@plugins/accounting/receivable/dto/customer-balance.dto';
import {
  assertNotFuture,
  milestoneFigures,
} from '@plugins/accounting/receivable/services/milestone-figures';
import { MILESTONE_NOT_FOUND } from '@plugins/accounting/receivable/services/payment-milestone.service';
import { ReceivableAccess } from '@plugins/accounting/receivable/services/receivable-access.service';

import type { AuthUserPayload } from '@kernel/core/auth/decorators/auth.decorators';

export const INVOICE_NOT_FOUND = 'Invoice not found';
const DUPLICATE_NUMBER = 'Invoice number already recorded';

export interface CustomerInvoiceView {
  id: number;
  milestoneId: number;
  orderId: number;
  invoiceNo: string;
  invoiceDate: string;
  amount: number;
  voidedAt: string | null;
}

interface InvoiceRow {
  id: number;
  milestoneId: number;
  orderId: number;
  invoiceNo: string;
  invoiceDate: string;
  amount: string;
  voidedAt: string | null;
}

const RETURNING = `RETURNING id, milestone_id AS "milestoneId", order_id AS "orderId",
  invoice_no AS "invoiceNo", invoice_date::text AS "invoiceDate", amount::text AS amount,
  voided_at AS "voidedAt"`;

const toView = (row: InvoiceRow): CustomerInvoiceView => ({
  ...row,
  amount: Number(row.amount),
});

/**
 * Writes of the customer invoices of a milestone. Every one takes the order row first, then
 * checks the actor's scope (404), then the milestone row, and decides on what it reads after
 * that: a create refuses a cancelled order (409), a void is still allowed on one.
 */
@Injectable()
export class CustomerInvoiceService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly access: ReceivableAccess,
  ) {}

  async create(
    milestoneId: number,
    dto: CreateCustomerInvoiceDto,
    actor: AuthUserPayload,
  ): Promise<CustomerInvoiceView> {
    assertNotFuture(dto.invoiceDate, 'Invoice date');
    const orderId = await this.access.orderOf(
      this.dataSource.manager,
      'payment_milestones',
      milestoneId,
      MILESTONE_NOT_FOUND,
    );
    return this.dataSource.transaction(async (manager) => {
      const order = await this.access.lockOrder(
        manager,
        actor,
        orderId,
        MILESTONE_NOT_FOUND,
      );
      const milestone = await this.access.lockMilestoneForBalance(
        manager,
        milestoneId,
      );
      if (!milestone || milestone.deleted) {
        throw new NotFoundException(MILESTONE_NOT_FOUND);
      }
      this.access.assertNotCancelled(order, 'invoice');
      await this.assertNumberFree(manager, dto.invoiceNo);
      const { invoiced } = await milestoneFigures(manager, milestoneId);
      const remaining = new Decimal(milestone.amount).minus(invoiced);
      if (new Decimal(dto.amount).gt(remaining)) {
        throw new ConflictException(
          `Invoice exceeds the milestone amount (remaining: ${remaining.toFixed(0)})`,
        );
      }
      try {
        const [row]: InvoiceRow[] = await manager.query(
          `INSERT INTO customer_invoices
             (milestone_id, order_id, invoice_no, invoice_date, amount, created_by, updated_by)
           VALUES ($1, $2, $3, $4, $5, $6, $6) ${RETURNING}`,
          [
            milestoneId,
            orderId,
            dto.invoiceNo,
            dto.invoiceDate,
            new Decimal(dto.amount).toFixed(0),
            actor.userId,
          ],
        );
        return toView(row);
      } catch (error: unknown) {
        // Another order's invoice took the number between the check and the insert.
        if (isPostgresUniqueViolation(error)) {
          throw new ConflictException(DUPLICATE_NUMBER);
        }
        throw error;
      }
    });
  }

  /** A void keeps the row, takes it out of every sum, and may not leave collected above invoiced. */
  async voidInvoice(
    id: number,
    dto: VoidEntryDto,
    actor: AuthUserPayload,
  ): Promise<CustomerInvoiceView> {
    const [located]: Array<{ order_id: number; milestone_id: number }> =
      await this.dataSource.query(
        `SELECT order_id, milestone_id FROM customer_invoices
          WHERE id = $1 AND is_deleted = false`,
        [id],
      );
    if (!located) throw new NotFoundException(INVOICE_NOT_FOUND);
    return this.dataSource.transaction(async (manager) => {
      await this.access.lockOrder(
        manager,
        actor,
        located.order_id,
        INVOICE_NOT_FOUND,
      );
      await this.access.lockMilestoneForBalance(manager, located.milestone_id);
      const [invoice]: Array<{ amount: string; voided_at: Date | null }> =
        await manager.query(
          `SELECT amount::text AS amount, voided_at FROM customer_invoices
            WHERE id = $1 AND is_deleted = false FOR UPDATE`,
          [id],
        );
      if (!invoice) throw new NotFoundException(INVOICE_NOT_FOUND);
      if (invoice.voided_at) {
        throw new ConflictException('The invoice is already void.');
      }
      const { invoiced, collected } = await milestoneFigures(
        manager,
        located.milestone_id,
      );
      if (invoiced.minus(invoice.amount).lt(collected)) {
        throw new ConflictException(
          'Voiding this invoice would leave the milestone collected above what is invoiced.',
        );
      }
      const [row]: [InvoiceRow[], number] = await manager.query(
        `UPDATE customer_invoices
            SET voided_at = NOW(), voided_by = $2, void_reason = $3,
                updated_by = $2, updated_at = NOW()
          WHERE id = $1 ${RETURNING}`,
        [id, actor.userId, dto.reason],
      );
      return toView(row[0]);
    });
  }

  /** A live, non-void invoice with this number (any case, any order) refuses a new one. */
  private async assertNumberFree(
    manager: EntityManager,
    invoiceNo: string,
  ): Promise<void> {
    const rows: unknown[] = await manager.query(
      `SELECT 1 FROM customer_invoices
        WHERE lower(invoice_no) = lower($1) AND voided_at IS NULL AND is_deleted = false`,
      [invoiceNo],
    );
    if (rows.length > 0) throw new ConflictException(DUPLICATE_NUMBER);
  }
}
