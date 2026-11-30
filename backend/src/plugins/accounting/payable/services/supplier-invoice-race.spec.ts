import { queuedBehind } from '@kernel/shared/testing/queued-behind.helper-spec';

import {
  openPayableHarness,
  type PayableHarness,
} from '@plugins/accounting/payable/payable-db.helper-spec';
import { describeWithDatabase } from '@plugins/accounting/receivable/receivable-db.helper-spec';

const ORDER_LOCK = `SELECT id FROM purchase_orders WHERE id = $1 FOR UPDATE`;

/**
 * Supplier invoice writes against each other and against a purchase order cancel at the same
 * moment, on the real Postgres of the compose stack. A holder keeps one row while every
 * contender queues behind it, so they run one after the other in the order they were started;
 * each must see what the one before committed.
 */
describeWithDatabase('Supplier invoice races (real Postgres)', () => {
  jest.setTimeout(120_000);

  let d: PayableHarness;

  beforeAll(async () => {
    d = await openPayableHarness();
  });

  afterAll(async () => {
    await d?.close();
  });

  const race = async (
    lockSql: string,
    lockId: number,
    contenders: Array<() => Promise<number>>,
  ) =>
    (await queuedBehind(d.dataSource, lockSql, [lockId], contenders)).map(
      (outcome) => (outcome.status === 'fulfilled' ? outcome.value : -1),
    );
  const onOrder = (
    purchaseOrderId: number,
    contenders: Array<() => Promise<number>>,
  ) => race(ORDER_LOCK, purchaseOrderId, contenders);
  /** A contender: the request is built and sent only when the race starts it. */
  const status = (send: () => PromiseLike<{ status: number }>) => async () =>
    (await send()).status;

  it('lets exactly one of two invoices that together exceed the total win', async () => {
    const { purchaseOrderId } = await d.newPurchaseOrder({ total: 1_000 });

    const results = await onOrder(purchaseOrderId, [
      status(() => d.invoice(purchaseOrderId, d.invoiceBody(600))),
      status(() => d.invoice(purchaseOrderId, d.invoiceBody(600))),
    ]);

    expect(results).toEqual([201, 409]);
    expect(await d.invoiced(purchaseOrderId)).toBe('600');
  });

  it('stores one of two invoices with one number on one order and refuses the other', async () => {
    const { purchaseOrderId } = await d.newPurchaseOrder({ total: 1_000 });
    const number = d.no('SAME-ORDER');

    const results = await onOrder(purchaseOrderId, [
      status(() =>
        d.invoice(purchaseOrderId, d.invoiceBody(100, { invoiceNo: number })),
      ),
      status(() =>
        d.invoice(purchaseOrderId, d.invoiceBody(100, { invoiceNo: number })),
      ),
    ]);

    expect(results).toEqual([201, 409]);
    expect(await d.rows(purchaseOrderId)).toHaveLength(1);
  });

  describe('the same number written on two purchase orders of one supplier', () => {
    it('stores one invoice and refuses the other with the number message instead of a server error', async () => {
      const first = await d.newPurchaseOrder({ total: 1_000 });
      const second = await d.newPurchaseOrder({
        total: 1_000,
        supplierId: first.supplierId,
      });
      const number = d.no('CROSS');
      const answers: Array<{ status: number; body: unknown }> = [];
      const send = (purchaseOrderId: number) => async (): Promise<number> => {
        const answer = await d.invoice(
          purchaseOrderId,
          d.invoiceBody(100, { invoiceNo: number }),
        );
        answers.push({ status: answer.status, body: answer.body });
        return answer.status;
      };

      // Both pass the checks (the number is free) and queue at the foreign key on the acting
      // user, which the holder keeps. Released together, one insert commits and the other
      // meets the unique index through the service.
      const results = await race(
        `SELECT id FROM users WHERE id = $1 FOR UPDATE`,
        d.actorId('accountant'),
        [send(first.purchaseOrderId), send(second.purchaseOrderId)],
      );

      expect([...results].sort()).toEqual([201, 409]);
      expect(
        answers.find((answer) => answer.status === 409)?.body,
      ).toMatchObject({ message: 'Supplier invoice number already recorded' });
      expect(
        (await d.rows(first.purchaseOrderId)).length +
          (await d.rows(second.purchaseOrderId)).length,
      ).toBe(1);
    });

    it('is held back by the unique index when a second live invoice is written around the service', async () => {
      const { purchaseOrderId, supplierId } = await d.newPurchaseOrder();
      const id = await d.recorded(purchaseOrderId, 100);
      const [{ invoice_no: number }] = (await d.rows(purchaseOrderId)).filter(
        (row) => row.id === id,
      );

      await expect(
        d.dataSource.query(
          `INSERT INTO supplier_invoices
             (purchase_order_id, supplier_id, invoice_no, invoice_date, amount)
           VALUES ($1, $2, $3, '2026-01-15', 100)`,
          [purchaseOrderId, supplierId, number.toUpperCase()],
        ),
      ).rejects.toMatchObject({ code: '23505' });
    });
  });

  describe('an invoice against the cancel of its purchase order', () => {
    const cancel = (purchaseOrderId: number) => async () => {
      await d.dataSource.transaction(async (manager) => {
        await manager.query(
          `SELECT id FROM purchase_orders WHERE id = $1 FOR UPDATE`,
          [purchaseOrderId],
        );
        await manager.query(
          `UPDATE purchase_orders SET status = 'cancelled' WHERE id = $1`,
          [purchaseOrderId],
        );
      });
      return 200;
    };

    it('refuses an invoice queued behind a cancel', async () => {
      const { purchaseOrderId } = await d.newPurchaseOrder();

      const results = await onOrder(purchaseOrderId, [
        cancel(purchaseOrderId),
        status(() => d.invoice(purchaseOrderId, d.invoiceBody(100))),
      ]);

      expect(results).toEqual([200, 409]);
      expect(await d.rows(purchaseOrderId)).toHaveLength(0);
    });

    it('lets an invoice queued ahead of the cancel succeed', async () => {
      const { purchaseOrderId } = await d.newPurchaseOrder();

      const results = await onOrder(purchaseOrderId, [
        status(() => d.invoice(purchaseOrderId, d.invoiceBody(100))),
        cancel(purchaseOrderId),
      ]);

      expect(results).toEqual([201, 200]);
      expect(await d.rows(purchaseOrderId)).toHaveLength(1);
    });
  });

  it('serialises an invoice and the void of another on one order so the sum never exceeds the total', async () => {
    const { purchaseOrderId } = await d.newPurchaseOrder({ total: 1_000 });
    const held = await d.recorded(purchaseOrderId, 800);

    const results = await onOrder(purchaseOrderId, [
      status(() => d.invoice(purchaseOrderId, d.invoiceBody(500))),
      status(() => d.voidInvoice(held)),
    ]);

    // The invoice ran first and found only 200 left; the void then freed the room.
    expect(results).toEqual([409, 200]);
    expect(await d.invoiced(purchaseOrderId)).toBe('0');
  });
});
