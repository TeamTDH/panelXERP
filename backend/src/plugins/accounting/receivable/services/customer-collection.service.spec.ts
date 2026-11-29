import { RECEIVABLE_MANAGE } from '@plugins/accounting/receivable/permissions/receivable.permissions';
import {
  describeWithDatabase,
  openReceivableHarness,
  type ReceivableHarness,
} from '@plugins/accounting/receivable/receivable-db.helper-spec';
import { vnToday } from '@plugins/production/_shared/utils/vn-today.util';

const messageOf = (res: { body: unknown }) =>
  (res.body as { message: string }).message;
const idOf = (res: { body: unknown }) => (res.body as { id: number }).id;

const addDays = (date: string, days: number): string => {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
};

describeWithDatabase('Customer collections (real Postgres)', () => {
  jest.setTimeout(120_000);

  let d: ReceivableHarness;

  beforeAll(async () => {
    d = await openReceivableHarness();
  });

  afterAll(async () => {
    await d?.close();
  });

  describe('the remaining balance', () => {
    it('refuses a collection while nothing is invoiced, showing a remaining of 0', async () => {
      const { milestoneId } = await d.funded({ amount: 1_000_000 });

      const res = await d
        .collect(milestoneId, d.collectionBody(1000))
        .expect(409);

      expect(messageOf(res)).toBe(
        'Amount exceeds the remaining balance (remaining: 0).',
      );
      expect((await d.children(milestoneId)).collections).toHaveLength(0);
    });

    it('refuses more than the rest with the exact message, then takes exactly the rest', async () => {
      const { milestoneId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1_000_000,
      });
      await d.collect(milestoneId, d.collectionBody(400_000)).expect(201);

      const over = await d
        .collect(milestoneId, d.collectionBody(700_000))
        .expect(409);

      expect(messageOf(over)).toBe(
        'Amount exceeds the remaining balance (remaining: 600000).',
      );
      await d.collect(milestoneId, d.collectionBody(600_000)).expect(201);
      // Collected equals the milestone amount: the milestone is paid.
      expect(await d.sums(milestoneId)).toEqual({
        invoiced: '1000000',
        collected: '1000000',
      });
    });

    it('counts only live invoices: a voided invoice leaves nothing to collect', async () => {
      const { milestoneId, invoiceId } = await d.funded({
        amount: 1_000_000,
        invoiced: 500_000,
      });
      await d.voidInvoice(invoiceId as number).expect(200);

      const res = await d.collect(milestoneId, d.collectionBody(1)).expect(409);

      expect(messageOf(res)).toBe(
        'Amount exceeds the remaining balance (remaining: 0).',
      );
    });
  });

  describe('input bounds (400)', () => {
    it.each([
      ['method card', { method: 'card' }],
      ['method null', { method: null }],
      ['a future collection date', { collectedDate: addDays(vnToday(), 1) }],
      ['a malformed collection date', { collectedDate: '01/02/2026' }],
      ['a note over 1000 characters', { note: 'x'.repeat(1001) }],
      ['amount 0', { amount: 0 }],
      ['amount -5', { amount: -5 }],
      ['amount 2.5', { amount: 2.5 }],
      ['amount null', { amount: null }],
      ['a missing request id', { clientRequestId: undefined }],
      ['a request id that is not a uuid', { clientRequestId: 'not-a-uuid' }],
      ['a null request id', { clientRequestId: null }],
    ])('refuses %s and stores nothing', async (_label, extra) => {
      const { milestoneId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1_000_000,
      });

      await d
        .collect(milestoneId, { ...d.collectionBody(1000), ...extra })
        .expect(400);

      expect((await d.children(milestoneId)).collections).toHaveLength(0);
    });

    it('treats a null note as no note, and accepts each method', async () => {
      const { milestoneId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1_000_000,
      });

      for (const method of ['cash', 'bank_transfer', 'other']) {
        const res = await d
          .collect(milestoneId, d.collectionBody(1000, { method, note: null }))
          .expect(201);
        expect(res.body).toMatchObject({ method, note: null, amount: 1000 });
      }
    });
  });

  describe('who may collect', () => {
    it('answers 404 to another sales owner before any 409, and 403 to the owner holding receivable:read only', async () => {
      // No invoice yet, so the accountant would get a 409 here.
      const { milestoneId } = await d.funded({
        amount: 1_000_000,
        owner: 'sales_a',
      });

      await d
        .collect(milestoneId, d.collectionBody(1000), 'salesA')
        .expect(403);
      await d.withGrant('salesB', RECEIVABLE_MANAGE, async () => {
        await d
          .collect(milestoneId, d.collectionBody(1000), 'salesB')
          .expect(404);
      });
      await d.collect(milestoneId, d.collectionBody(1000)).expect(409);
    });

    it('answers the same 404 for a missing milestone and a hidden one', async () => {
      const { milestoneId } = await d.funded({ amount: 1_000_000 });
      const missing = await d
        .collect(2147483000, d.collectionBody(1000))
        .expect(404);

      await d.withGrant('salesB', RECEIVABLE_MANAGE, async () => {
        const hidden = await d
          .collect(milestoneId, d.collectionBody(1000), 'salesB')
          .expect(404);
        expect(hidden.body).toEqual(missing.body);
      });
    });
  });

  describe('a retry with the same request id', () => {
    it('stores one row and answers the replay with the first record (201 then 200)', async () => {
      const { milestoneId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1_000_000,
      });
      const body = d.collectionBody(300_000, { note: 'Deposit' });

      const first = await d.collect(milestoneId, body).expect(201);
      const replay = await d.collect(milestoneId, body).expect(200);

      expect(replay.body).toEqual(first.body);
      expect((await d.children(milestoneId)).collections).toHaveLength(1);
      expect((await d.sums(milestoneId)).collected).toBe('300000');
    });

    it('answers 200 for the same id and the same note, and for no note both times', async () => {
      const { milestoneId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1_000_000,
      });
      const noted = d.collectionBody(1000, { note: 'Deposit' });
      const plain = d.collectionBody(1000);
      const first = await d.collect(milestoneId, noted).expect(201);
      await d.collect(milestoneId, plain).expect(201);

      const replay = await d
        .collect(milestoneId, { ...noted, note: '  Deposit ' })
        .expect(200);
      await d.collect(milestoneId, plain).expect(200);
      await d.collect(milestoneId, { ...plain, note: null }).expect(200);

      expect(replay.body).toEqual(first.body);
      expect((await d.children(milestoneId)).collections).toHaveLength(2);
    });

    it('answers 409 for the same id with another note, a note added or a note dropped', async () => {
      const { milestoneId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1_000_000,
      });
      const noted = d.collectionBody(1000, { note: 'Deposit' });
      const plain = d.collectionBody(1000);
      await d.collect(milestoneId, noted).expect(201);
      await d.collect(milestoneId, plain).expect(201);

      const changed = await d
        .collect(milestoneId, { ...noted, note: 'Final payment' })
        .expect(409);
      expect(messageOf(changed)).toBe('Request id already used');
      await d.collect(milestoneId, { ...noted, note: undefined }).expect(409);
      await d.collect(milestoneId, { ...plain, note: 'Added' }).expect(409);
      expect((await d.children(milestoneId)).collections).toHaveLength(2);
    });

    it('still answers 200 when the first request settled the milestone', async () => {
      const { milestoneId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1_000_000,
      });
      const body = d.collectionBody(1_000_000);
      const first = await d.collect(milestoneId, body).expect(201);

      // The balance is now 0: the balance rule would answer 409 to a new request.
      const replay = await d.collect(milestoneId, body).expect(200);

      expect(idOf(replay)).toBe(idOf(first));
      await d.collect(milestoneId, d.collectionBody(1)).expect(409);
    });

    it('still answers 200 after the order was cancelled', async () => {
      const { orderId, milestoneId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1_000_000,
      });
      const body = d.collectionBody(1000);
      await d.collect(milestoneId, body).expect(201);
      await d.setOrderStatus(orderId, 'cancelled');

      await d.collect(milestoneId, body).expect(200);
      await d.collect(milestoneId, d.collectionBody(1000)).expect(409);
    });

    it('answers 409 when the id returns with another amount, date, method or milestone', async () => {
      const { milestoneId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1_000_000,
      });
      const body = d.collectionBody(300_000);
      await d.collect(milestoneId, body).expect(201);

      const other = await d
        .collect(milestoneId, { ...body, amount: 300_001 })
        .expect(409);
      expect(messageOf(other)).toBe('Request id already used');
      await d.collect(milestoneId, { ...body, method: 'cash' }).expect(409);
      await d
        .collect(milestoneId, { ...body, collectedDate: '2026-02-02' })
        .expect(409);
      const elsewhere = await d.funded({ amount: 1000, invoiced: 1000 });
      await d.collect(elsewhere.milestoneId, body).expect(409);
      expect((await d.children(milestoneId)).collections).toHaveLength(1);
    });
  });

  describe('the collection date', () => {
    it('refuses a date before the first live invoice of the milestone and accepts the same day', async () => {
      const { milestoneId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1_000_000,
      });

      await d
        .collect(
          milestoneId,
          d.collectionBody(1000, { collectedDate: '2026-01-14' }),
        )
        .expect(400);
      await d
        .collect(
          milestoneId,
          d.collectionBody(1000, { collectedDate: '2026-01-15' }),
        )
        .expect(201);
    });

    it('accepts today in Vietnam', async () => {
      const { milestoneId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1_000_000,
      });

      await d
        .collect(
          milestoneId,
          d.collectionBody(1000, { collectedDate: vnToday() }),
        )
        .expect(201);
    });
  });

  describe('invoice numbers, trimmed and compared in any case', () => {
    it('refuses " inv-9 " after "INV-9"', async () => {
      const { milestoneId } = await d.funded({ amount: 1_000_000 });
      await d
        .invoice(milestoneId, d.invoiceBody(1000, { invoiceNo: d.no('INV-9') }))
        .expect(201);

      const res = await d
        .invoice(
          milestoneId,
          d.invoiceBody(1000, {
            invoiceNo: ` ${d.no('INV-9').toLowerCase()} `,
          }),
        )
        .expect(409);

      expect(messageOf(res)).toBe('Invoice number already recorded');
    });
  });

  describe('a cancelled order', () => {
    it('refuses a new collection with 409 but accepts the void of an old one', async () => {
      const { orderId, milestoneId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1_000_000,
      });
      const first = await d
        .collect(milestoneId, d.collectionBody(1000))
        .expect(201);
      await d.setOrderStatus(orderId, 'cancelled');

      await d.collect(milestoneId, d.collectionBody(1000)).expect(409);
      await d.voidCollection(idOf(first)).expect(200);
    });
  });

  describe('voiding a collection', () => {
    it('reopens the balance so a new collection up to it succeeds', async () => {
      const { milestoneId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1_000_000,
      });
      const full = await d
        .collect(milestoneId, d.collectionBody(1_000_000))
        .expect(201);
      await d.collect(milestoneId, d.collectionBody(1)).expect(409);

      await d.voidCollection(idOf(full)).expect(200);

      await d.collect(milestoneId, d.collectionBody(1_000_000)).expect(201);
    });

    it('keeps the row with who, when and why and leaves it out of the sums', async () => {
      const { milestoneId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1_000_000,
      });
      const first = await d
        .collect(milestoneId, d.collectionBody(250_000))
        .expect(201);

      const res = await d
        .voidCollection(idOf(first), { reason: ' Bank rejected it ' })
        .expect(200);

      expect(res.body).toMatchObject({ id: idOf(first), amount: 250_000 });
      const [row] = (await d.children(milestoneId)).collections;
      expect(row.voided_at).not.toBeNull();
      expect(row.voided_by).toEqual(expect.any(Number));
      expect(row.void_reason).toBe('Bank rejected it');
      expect((await d.sums(milestoneId)).collected).toBe('0');
    });

    it('is refused a second time', async () => {
      const { milestoneId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1_000_000,
      });
      const first = await d
        .collect(milestoneId, d.collectionBody(1000))
        .expect(201);
      await d.voidCollection(idOf(first)).expect(200);

      await d.voidCollection(idOf(first)).expect(409);
    });

    it.each([
      ['an empty reason', { reason: '' }],
      ['a reason over 1000 characters', { reason: 'x'.repeat(1001) }],
      ['a null reason', { reason: null }],
      ['no reason', {}],
    ])('refuses %s with 400 and voids nothing', async (_label, body) => {
      const { milestoneId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1_000_000,
      });
      const first = await d
        .collect(milestoneId, d.collectionBody(1000))
        .expect(201);

      await d.voidCollection(idOf(first), body).expect(400);

      expect((await d.sums(milestoneId)).collected).toBe('1000');
    });

    it('answers the same 404 for a missing collection and a hidden one', async () => {
      const { milestoneId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1_000_000,
      });
      const first = await d
        .collect(milestoneId, d.collectionBody(1000))
        .expect(201);
      const missing = await d.voidCollection(2147483000).expect(404);

      await d.withGrant('salesB', RECEIVABLE_MANAGE, async () => {
        const hidden = await d
          .voidCollection(idOf(first), { reason: 'x' }, 'salesB')
          .expect(404);
        expect(hidden.body).toEqual(missing.body);
      });
    });
  });
});
