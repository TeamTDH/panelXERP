import {
  openPayableHarness,
  type PayableHarness,
} from '@plugins/accounting/payable/payable-db.helper-spec';
import { describeWithDatabase } from '@plugins/accounting/receivable/receivable-db.helper-spec';
import { vnToday } from '@plugins/production/_shared/utils/vn-today.util';

const messageOf = (res: { body: unknown }) =>
  (res.body as { message: string }).message;

const addDays = (date: string, days: number): string => {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
};

/** Freezes only `Date`, so the database driver and HTTP timers keep running. */
const freezeClockAt = (iso: string) =>
  jest.useFakeTimers({
    now: new Date(iso),
    doNotFake: [
      'hrtime',
      'nextTick',
      'performance',
      'queueMicrotask',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'requestIdleCallback',
      'cancelIdleCallback',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout',
    ],
  });

describeWithDatabase('Supplier invoices (real Postgres)', () => {
  jest.setTimeout(120_000);

  let d: PayableHarness;

  beforeAll(async () => {
    d = await openPayableHarness();
  });

  afterAll(async () => {
    await d?.close();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('the purchase order status', () => {
    it.each(['approved', 'partially_received', 'received', 'closed'])(
      'takes an invoice on a %s order',
      async (status) => {
        const { purchaseOrderId } = await d.newPurchaseOrder({ status });

        const res = await d
          .invoice(purchaseOrderId, d.invoiceBody(100))
          .expect(201);

        expect(res.body).toMatchObject({
          purchaseOrderId,
          amount: 100,
          voidedAt: null,
        });
      },
    );

    it.each(['draft', 'pending_approval', 'cancelled'])(
      'refuses an invoice on a %s order with 409 and stores nothing',
      async (status) => {
        const { purchaseOrderId } = await d.newPurchaseOrder({ status });

        await d.invoice(purchaseOrderId, d.invoiceBody(100)).expect(409);

        expect(await d.rows(purchaseOrderId)).toHaveLength(0);
      },
    );

    it('answers 404 for a purchase order that does not exist', async () => {
      await d.invoice(2147483000, d.invoiceBody(100)).expect(404);
    });
  });

  describe('the amount a purchase order has left to invoice', () => {
    it('refuses 500 after 600 on a 1 000 total with the remaining room, and takes the exact rest', async () => {
      const { purchaseOrderId } = await d.newPurchaseOrder({ total: 1_000 });
      await d.recorded(purchaseOrderId, 600);

      const over = await d
        .invoice(purchaseOrderId, d.invoiceBody(500))
        .expect(409);

      expect(messageOf(over)).toBe(
        'Invoices exceed the purchase order total (remaining: 400)',
      );
      await d.invoice(purchaseOrderId, d.invoiceBody(400)).expect(201);
      expect(await d.invoiced(purchaseOrderId)).toBe('1000');
    });

    it.each([
      ['amount 0', { amount: 0 }],
      ['amount -1', { amount: -1 }],
      ['amount 1.5', { amount: 1.5 }],
      ['amount null', { amount: null }],
      ['amount missing', { amount: undefined }],
      ['an invoice number null', { invoiceNo: null }],
      ['an empty invoice number', { invoiceNo: '   ' }],
      ['an invoice number over 50 characters', { invoiceNo: 'x'.repeat(51) }],
      ['a malformed invoice date', { invoiceDate: '15/01/2026' }],
      ['an invoice date null', { invoiceDate: null }],
      ['a malformed due date', { dueDate: '31/01/2026' }],
    ])('refuses %s with 400 and stores nothing', async (_label, extra) => {
      const { purchaseOrderId } = await d.newPurchaseOrder();

      await d.invoice(purchaseOrderId, d.invoiceBody(100, extra)).expect(400);

      expect(await d.rows(purchaseOrderId)).toHaveLength(0);
    });

    it('accepts an amount with 10 digits when the order has the room', async () => {
      const { purchaseOrderId } = await d.newPurchaseOrder({
        total: 9_999_999_999,
      });

      await d
        .invoice(purchaseOrderId, d.invoiceBody(9_999_999_999))
        .expect(201);
    });
  });

  describe('the invoice number', () => {
    it('is refused when the same supplier already has it, also trimmed and in another case', async () => {
      const first = await d.newPurchaseOrder();
      const second = await d.newPurchaseOrder({
        supplierId: first.supplierId,
      });
      await d
        .invoice(
          first.purchaseOrderId,
          d.invoiceBody(100, { invoiceNo: d.no('INV-1') }),
        )
        .expect(201);

      const same = await d
        .invoice(
          second.purchaseOrderId,
          d.invoiceBody(100, { invoiceNo: d.no('INV-1') }),
        )
        .expect(409);
      await d
        .invoice(
          second.purchaseOrderId,
          d.invoiceBody(100, {
            invoiceNo: ` ${d.no('INV-1').toLowerCase()} `,
          }),
        )
        .expect(409);

      expect(messageOf(same)).toBe('Supplier invoice number already recorded');
      expect(await d.rows(second.purchaseOrderId)).toHaveLength(0);
    });

    it('is accepted for another supplier’s purchase order', async () => {
      const first = await d.newPurchaseOrder();
      const other = await d.newPurchaseOrder();
      const number = d.no('SHARED');
      await d
        .invoice(
          first.purchaseOrderId,
          d.invoiceBody(100, { invoiceNo: number }),
        )
        .expect(201);

      await d
        .invoice(
          other.purchaseOrderId,
          d.invoiceBody(100, { invoiceNo: number }),
        )
        .expect(201);
    });

    it('can be used again once the invoice that held it is voided', async () => {
      const { purchaseOrderId } = await d.newPurchaseOrder();
      const number = d.no('REUSE');
      const id = await d.recorded(purchaseOrderId, 100, { invoiceNo: number });
      await d
        .invoice(purchaseOrderId, d.invoiceBody(100, { invoiceNo: number }))
        .expect(409);
      await d.voidInvoice(id).expect(200);

      await d
        .invoice(purchaseOrderId, d.invoiceBody(100, { invoiceNo: number }))
        .expect(201);
    });
  });

  describe('the dates', () => {
    it('refuses an invoice dated tomorrow in Vietnam with 400 and accepts today', async () => {
      const { purchaseOrderId } = await d.newPurchaseOrder();

      await d
        .invoice(
          purchaseOrderId,
          d.invoiceBody(100, { invoiceDate: addDays(vnToday(), 1) }),
        )
        .expect(400);
      await d
        .invoice(
          purchaseOrderId,
          d.invoiceBody(100, { invoiceDate: vnToday() }),
        )
        .expect(201);
    });

    it('uses the Vietnam date at 18:00Z, when it is already the next day', async () => {
      const { purchaseOrderId } = await d.newPurchaseOrder();
      freezeClockAt('2031-01-01T18:00:00Z');
      expect(vnToday()).toBe('2031-01-02');

      await d
        .invoice(
          purchaseOrderId,
          d.invoiceBody(100, { invoiceDate: '2031-01-02' }),
        )
        .expect(201);
      await d
        .invoice(
          purchaseOrderId,
          d.invoiceBody(100, { invoiceDate: '2031-01-03' }),
        )
        .expect(400);
    });

    it('refuses a due date before the invoice date and accepts the same day and later', async () => {
      const { purchaseOrderId } = await d.newPurchaseOrder();

      await d
        .invoice(purchaseOrderId, d.invoiceBody(100, { dueDate: '2026-01-14' }))
        .expect(400);
      await d
        .invoice(purchaseOrderId, d.invoiceBody(100, { dueDate: '2026-01-15' }))
        .expect(201);
      const later = await d
        .invoice(purchaseOrderId, d.invoiceBody(100, { dueDate: '2026-03-01' }))
        .expect(201);
      expect(later.body).toMatchObject({ dueDate: '2026-03-01' });
      expect(await d.rows(purchaseOrderId)).toHaveLength(2);
    });

    it('takes an invoice with no due date, or a null one, as having none', async () => {
      const { purchaseOrderId } = await d.newPurchaseOrder();

      const none = await d
        .invoice(purchaseOrderId, d.invoiceBody(100))
        .expect(201);
      const nulled = await d
        .invoice(purchaseOrderId, d.invoiceBody(100, { dueDate: null }))
        .expect(201);

      expect(none.body).toMatchObject({ dueDate: null });
      expect(nulled.body).toMatchObject({ dueDate: null });
    });
  });

  describe('the supplier', () => {
    it('is the purchase order’s, copied under the lock', async () => {
      const { purchaseOrderId, supplierId } = await d.newPurchaseOrder();

      const res = await d
        .invoice(purchaseOrderId, d.invoiceBody(100))
        .expect(201);

      expect(res.body).toMatchObject({ supplierId });
      expect((await d.rows(purchaseOrderId))[0].supplier_id).toBe(supplierId);
    });

    it('cannot be named in the request: a supplierId is refused with 400 and nothing is stored', async () => {
      const { purchaseOrderId } = await d.newPurchaseOrder();
      const other = await d.newSupplier();

      await d
        .invoice(purchaseOrderId, d.invoiceBody(100, { supplierId: other }))
        .expect(400);

      expect(await d.rows(purchaseOrderId)).toHaveLength(0);
    });
  });

  describe('the goods receipts of the order', () => {
    it('are untouched by recording and voiding an invoice', async () => {
      const { purchaseOrderId } = await d.newPurchaseOrder({
        status: 'partially_received',
      });
      await d.addReceipt(purchaseOrderId);
      const before = await d.receiptState(purchaseOrderId);
      expect(before.receipts).toHaveLength(1);
      expect(before.lines).toHaveLength(1);
      expect(before.movements.length).toBeGreaterThanOrEqual(1);

      const id = await d.recorded(purchaseOrderId, 100);
      await d.voidInvoice(id).expect(200);

      expect(await d.receiptState(purchaseOrderId)).toEqual(before);
    });
  });

  describe('voiding an invoice', () => {
    it('keeps the row with who, when and why, and leaves it out of the sum', async () => {
      const { purchaseOrderId } = await d.newPurchaseOrder({ total: 1_000 });
      const id = await d.recorded(purchaseOrderId, 700);
      await d.invoice(purchaseOrderId, d.invoiceBody(400)).expect(409);

      const res = await d
        .voidInvoice(id, { reason: '  Typo in the amount ' })
        .expect(200);

      expect(res.body).toMatchObject({
        id,
        voidedAt: expect.any(String) as string,
      });
      const [row] = await d.rows(purchaseOrderId);
      expect(row.voided_at).not.toBeNull();
      expect(row.voided_by).toEqual(expect.any(Number));
      expect(row.void_reason).toBe('Typo in the amount');
      expect(await d.invoiced(purchaseOrderId)).toBe('0');
      // The freed room can be invoiced in full: the void left the sum.
      await d.invoice(purchaseOrderId, d.invoiceBody(1_000)).expect(201);
    });

    it.each([
      ['an empty reason', { reason: '  ' }],
      ['a reason over 1000 characters', { reason: 'x'.repeat(1001) }],
      ['a null reason', { reason: null }],
      ['no reason', {}],
    ])('refuses %s with 400 and voids nothing', async (_label, body) => {
      const { purchaseOrderId } = await d.newPurchaseOrder();
      const id = await d.recorded(purchaseOrderId, 100);

      await d.voidInvoice(id, body).expect(400);

      expect(await d.invoiced(purchaseOrderId)).toBe('100');
    });

    it('is refused a second time with 409', async () => {
      const { purchaseOrderId } = await d.newPurchaseOrder();
      const id = await d.recorded(purchaseOrderId, 100);
      await d.voidInvoice(id).expect(200);

      await d.voidInvoice(id).expect(409);
    });

    it('is still allowed once the purchase order is cancelled', async () => {
      const { purchaseOrderId } = await d.newPurchaseOrder();
      const id = await d.recorded(purchaseOrderId, 100);
      await d.setStatus(purchaseOrderId, 'cancelled');

      await d.voidInvoice(id).expect(200);

      expect(await d.invoiced(purchaseOrderId)).toBe('0');
    });

    it('answers 404 for a missing supplier invoice', async () => {
      const missing = await d.voidInvoice(2147483000).expect(404);

      expect(messageOf(missing)).toBe('Supplier invoice not found');
    });
  });
});
