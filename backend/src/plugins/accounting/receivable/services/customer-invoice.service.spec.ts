import { RECEIVABLE_MANAGE } from '@plugins/accounting/receivable/permissions/receivable.permissions';
import {
  describeWithDatabase,
  openReceivableHarness,
  type ReceivableHarness,
} from '@plugins/accounting/receivable/receivable-db.helper-spec';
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

describeWithDatabase('Customer invoices (real Postgres)', () => {
  jest.setTimeout(120_000);

  let d: ReceivableHarness;

  beforeAll(async () => {
    d = await openReceivableHarness();
  });

  afterAll(async () => {
    await d?.close();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('the amount a milestone has left to invoice', () => {
    it('refuses 50% after 60% of the milestone with the remaining room, and takes the exact rest', async () => {
      const { milestoneId } = await d.funded({ amount: 1_000_000 });
      await d
        .invoice(milestoneId, d.invoiceBody(600_000, { invoiceNo: d.no('A') }))
        .expect(201);

      const over = await d
        .invoice(milestoneId, d.invoiceBody(500_000, { invoiceNo: d.no('B') }))
        .expect(409);

      expect(messageOf(over)).toBe(
        'Invoice exceeds the milestone amount (remaining: 400000)',
      );
      await d
        .invoice(milestoneId, d.invoiceBody(400_000, { invoiceNo: d.no('C') }))
        .expect(201);
      expect((await d.sums(milestoneId)).invoiced).toBe('1000000');
    });

    it.each([
      ['amount 0', { amount: 0 }],
      ['amount -5', { amount: -5 }],
      ['amount 2.5', { amount: 2.5 }],
      ['amount null', { amount: null }],
      ['amount missing', { amount: undefined }],
      ['invoice number null', { invoiceNo: null }],
      ['an empty invoice number', { invoiceNo: '   ' }],
      ['an invoice number over 50 characters', { invoiceNo: 'x'.repeat(51) }],
      ['a malformed invoice date', { invoiceDate: '15/01/2026' }],
      ['an invoice date null', { invoiceDate: null }],
    ])('refuses %s with 400 and stores nothing', async (_label, extra) => {
      const { milestoneId } = await d.funded({ amount: 1_000_000 });

      await d.invoice(milestoneId, d.invoiceBody(1000, extra)).expect(400);

      expect((await d.children(milestoneId)).invoices).toHaveLength(0);
    });

    it('accepts an amount with 10 digits when the milestone has the room', async () => {
      const { milestoneId } = await d.funded({ amount: 9_999_999_999 });

      await d.invoice(milestoneId, d.invoiceBody(9_999_999_999)).expect(201);
    });
  });

  describe('the invoice number', () => {
    it('is refused when taken, even by an invoice on another order', async () => {
      const first = await d.funded({ amount: 1_000_000 });
      const other = await d.funded({ amount: 1_000_000 });
      const number = d.no('SHARED');
      await d
        .invoice(first.milestoneId, d.invoiceBody(1000, { invoiceNo: number }))
        .expect(201);

      const res = await d
        .invoice(other.milestoneId, d.invoiceBody(1000, { invoiceNo: number }))
        .expect(409);

      expect(messageOf(res)).toBe('Invoice number already recorded');
      expect((await d.children(other.milestoneId)).invoices).toHaveLength(0);
    });

    it('can be used again once the invoice that held it is voided', async () => {
      const { milestoneId, invoiceId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1000,
      });
      const [{ invoice_no: number }]: Array<{ invoice_no: string }> =
        await d.dataSource.query(
          `SELECT invoice_no FROM customer_invoices WHERE id = $1`,
          [invoiceId],
        );

      await d
        .invoice(milestoneId, d.invoiceBody(1000, { invoiceNo: number }))
        .expect(409);
      await d.voidInvoice(invoiceId as number).expect(200);
      await d
        .invoice(milestoneId, d.invoiceBody(1000, { invoiceNo: number }))
        .expect(201);
    });
  });

  describe('the invoice date', () => {
    it('refuses tomorrow in Vietnam with 400 and accepts today', async () => {
      const { milestoneId } = await d.funded({ amount: 1_000_000 });

      await d
        .invoice(
          milestoneId,
          d.invoiceBody(1000, {
            invoiceNo: d.no('TOMORROW'),
            invoiceDate: addDays(vnToday(), 1),
          }),
        )
        .expect(400);
      await d
        .invoice(
          milestoneId,
          d.invoiceBody(1000, {
            invoiceNo: d.no('TODAY'),
            invoiceDate: vnToday(),
          }),
        )
        .expect(201);
    });

    it('uses the Vietnam date at 18:00Z, when it is already the next day', async () => {
      const { milestoneId } = await d.funded({ amount: 1_000_000 });
      freezeClockAt('2031-01-01T18:00:00Z');
      expect(vnToday()).toBe('2031-01-02');

      await d
        .invoice(
          milestoneId,
          d.invoiceBody(1000, {
            invoiceNo: d.no('VN-TODAY'),
            invoiceDate: '2031-01-02',
          }),
        )
        .expect(201);
      await d
        .invoice(
          milestoneId,
          d.invoiceBody(1000, {
            invoiceNo: d.no('VN-TOMORROW'),
            invoiceDate: '2031-01-03',
          }),
        )
        .expect(400);
    });
  });

  describe('a cancelled order', () => {
    it('refuses a new invoice with 409 but still accepts the void of an old one', async () => {
      const { orderId, milestoneId, invoiceId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1000,
      });
      await d.setOrderStatus(orderId, 'cancelled');

      await d.invoice(milestoneId, d.invoiceBody(1000)).expect(409);
      await d.voidInvoice(invoiceId as number).expect(200);

      expect((await d.sums(milestoneId)).invoiced).toBe('0');
    });
  });

  describe('where the milestone is', () => {
    it('answers the same 404 for a missing milestone and a hidden one', async () => {
      const { milestoneId } = await d.funded({ amount: 1_000_000 });
      const missing = await d
        .invoice(2147483000, d.invoiceBody(1000))
        .expect(404);

      await d.withGrant('salesB', RECEIVABLE_MANAGE, async () => {
        const hidden = await d
          .invoice(milestoneId, d.invoiceBody(1000), 'salesB')
          .expect(404);
        expect(hidden.body).toEqual(missing.body);
      });
      expect((await d.children(milestoneId)).invoices).toHaveLength(0);
    });
  });

  describe('voiding an invoice', () => {
    it('keeps the row with who, when and why, and leaves it out of the sums', async () => {
      const { milestoneId, invoiceId } = await d.funded({
        amount: 1_000_000,
        invoiced: 700_000,
      });
      const [before] = (await d.children(milestoneId)).invoices;
      expect(before.voided_at).toBeNull();

      const res = await d
        .voidInvoice(invoiceId as number, { reason: '  Typo in the number ' })
        .expect(200);

      expect(res.body).toMatchObject({
        id: invoiceId,
        voidedAt: expect.any(String) as string,
      });
      const [after] = (await d.children(milestoneId)).invoices;
      expect(after.voided_at).not.toBeNull();
      expect(after.voided_by).toEqual(expect.any(Number));
      expect(after.void_reason).toBe('Typo in the number');
      expect((await d.sums(milestoneId)).invoiced).toBe('0');
      // The freed room can be invoiced again in full: the void left the sum.
      await d
        .invoice(
          milestoneId,
          d.invoiceBody(1_000_000, { invoiceNo: d.no('AGAIN') }),
        )
        .expect(201);
    });

    it('is refused a second time', async () => {
      const { invoiceId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1000,
      });
      await d.voidInvoice(invoiceId as number).expect(200);

      await d.voidInvoice(invoiceId as number).expect(409);
    });

    it.each([
      ['an empty reason', { reason: '  ' }],
      ['a reason over 1000 characters', { reason: 'x'.repeat(1001) }],
      ['a null reason', { reason: null }],
      ['no reason', {}],
    ])('refuses %s with 400 and voids nothing', async (_label, body) => {
      const { milestoneId, invoiceId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1000,
      });

      await d.voidInvoice(invoiceId as number, body).expect(400);

      expect((await d.sums(milestoneId)).invoiced).toBe('1000');
    });

    it('is refused when the collections would exceed what stays invoiced, and allowed below it', async () => {
      const { milestoneId } = await d.funded({
        amount: 1_000_000,
        invoiced: 600_000,
      });
      const second = await d
        .invoice(
          milestoneId,
          d.invoiceBody(400_000, { invoiceNo: d.no('SECOND') }),
        )
        .expect(201);
      const secondId = (second.body as { id: number }).id;
      await d.collect(milestoneId, d.collectionBody(700_000)).expect(201);

      // 1 000 000 invoiced - 400 000 = 600 000 left, below the 700 000 collected.
      await d.voidInvoice(secondId).expect(409);
      expect((await d.sums(milestoneId)).invoiced).toBe('1000000');
      // The same void passes once enough was collected back.
      const [collection] = (await d.children(milestoneId)).collections;
      await d.voidCollection(collection.id).expect(200);
      await d.collect(milestoneId, d.collectionBody(600_000)).expect(201);
      await d.voidInvoice(secondId).expect(200);
      expect(await d.sums(milestoneId)).toEqual({
        invoiced: '600000',
        collected: '600000',
      });
    });

    it('answers the same 404 for a missing invoice and a hidden one', async () => {
      const { invoiceId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1000,
      });
      const missing = await d.voidInvoice(2147483000).expect(404);

      await d.withGrant('salesB', RECEIVABLE_MANAGE, async () => {
        const hidden = await d
          .voidInvoice(invoiceId as number, { reason: 'x' }, 'salesB')
          .expect(404);
        expect(hidden.body).toEqual(missing.body);
      });
    });
  });
});
