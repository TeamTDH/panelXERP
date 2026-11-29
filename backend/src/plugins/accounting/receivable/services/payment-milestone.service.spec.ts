import { RECEIVABLE_MANAGE } from '@plugins/accounting/receivable/permissions/receivable.permissions';
import {
  describeWithDatabase,
  openReceivableHarness,
  type ReceivableHarness,
} from '@plugins/accounting/receivable/receivable-db.helper-spec';

const DUE = '2031-06-30';
const body = (extra: object) => ({ name: 'Đợt 1', dueDate: DUE, ...extra });
const EXCEED = (remaining: number) =>
  `Milestones exceed the order total (remaining: ${remaining})`;

describeWithDatabase('Payment milestones (real Postgres)', () => {
  jest.setTimeout(120_000);

  let d: ReceivableHarness;

  beforeAll(async () => {
    d = await openReceivableHarness();
  });

  afterAll(async () => {
    await d?.close();
  });

  const amounts = async (orderId: number) =>
    (await d.rows(orderId))
      .filter((row) => !row.is_deleted)
      .map((row) => row.amount);

  describe('percent and amount', () => {
    it('converts 30% of 1 000 001 half-up to whole dong and keeps the percent', async () => {
      const orderId = await d.newOrder({ total: 1_000_001 });

      const res = await d.post(orderId, body({ percent: 30 })).expect(201);

      expect(Object.keys(res.body as object).sort()).toEqual([
        'amount',
        'dueDate',
        'id',
        'name',
        'orderId',
        'percent',
      ]);
      expect(res.body).toMatchObject({
        orderId,
        name: 'Đợt 1',
        percent: 30,
        amount: 300000,
        dueDate: DUE,
      });
    });

    it('rounds half up, never down: 50.5% of 1 000 001 is 505 000.505 -> 505 001', async () => {
      const orderId = await d.newOrder({ total: 1_000_001 });

      const res = await d.post(orderId, body({ percent: 50.5 })).expect(201);

      expect((res.body as { amount: number }).amount).toBe(505001);
    });

    it('stores an amount-only milestone with a null percent', async () => {
      const orderId = await d.newOrder();

      const res = await d.post(orderId, body({ amount: 250000 })).expect(201);

      expect(res.body).toMatchObject({ percent: null, amount: 250000 });
    });

    it('takes the remainder on the write that completes 100%: 50/50 and 30/70 of 1 000 001', async () => {
      const half = await d.newOrder({ total: 1_000_001 });
      await d.milestone(half, body({ percent: 50 }));
      await d.milestone(half, body({ percent: 50 }));
      expect(await amounts(half)).toEqual(['500001', '500000']);

      const split = await d.newOrder({ total: 1_000_001 });
      await d.milestone(split, body({ percent: 30 }));
      await d.milestone(split, body({ percent: 70 }));
      expect(await amounts(split)).toEqual(['300000', '700001']);
    });

    it('keeps plain half-up figures while the percents stay below 100: 30% and 60%', async () => {
      const orderId = await d.newOrder({ total: 1_000_001 });
      await d.milestone(orderId, body({ percent: 30 }));
      await d.milestone(orderId, body({ percent: 60 }));

      expect(await amounts(orderId)).toEqual(['300000', '600001']);
    });

    it('counts an amount-entered milestone in the amounts the remainder leaves', async () => {
      const orderId = await d.newOrder({ total: 1_000_001 });
      await d.milestone(orderId, body({ amount: 100000 }));
      await d.milestone(orderId, body({ percent: 40 }));
      await d.milestone(orderId, body({ percent: 60 }));

      expect(await amounts(orderId)).toEqual(['100000', '400000', '500001']);
    });

    it('keeps the sum within a fractional order total: 50/50 of 1 000 000.50', async () => {
      const orderId = await d.newOrder({ total: '1000000.50' });

      await d.post(orderId, body({ percent: 50 })).expect(201);
      await d.post(orderId, body({ percent: 50 })).expect(201);

      const sum = (await amounts(orderId)).reduce((a, b) => a + Number(b), 0);
      expect(sum).toBeLessThanOrEqual(1000000.5);
      expect(await amounts(orderId)).toEqual(['500000', '500000']);
    });

    it('accepts a due date in the past and a 10-digit amount that fits the total', async () => {
      const orderId = await d.newOrder({ total: 9_999_999_999 });
      const yesterday = new Date(Date.now() - 86_400_000)
        .toISOString()
        .slice(0, 10);

      await d
        .post(orderId, body({ amount: 9_999_999_999, dueDate: yesterday }))
        .expect(201);
    });
  });

  describe('input bounds (400)', () => {
    it.each([
      ['both percent and amount', { percent: 10, amount: 1000 }],
      ['neither percent nor amount', {}],
      ['a null percent and no amount', { percent: null }],
      ['a null amount and no percent', { amount: null }],
      ['both percent and amount null', { percent: null, amount: null }],
      ['amount 0', { amount: 0 }],
      ['amount -1', { amount: -1 }],
      ['amount 1.5', { amount: 1.5 }],
      ['percent 0', { percent: 0 }],
      ['percent 100.01', { percent: 100.01 }],
      ['percent with 3 decimals', { percent: 10.123 }],
      ['a malformed due date', { amount: 1000, dueDate: '31/12/2031' }],
      [
        'a due date with a time',
        { amount: 1000, dueDate: '2031-12-31T00:00:00Z' },
      ],
      ['an empty name', { amount: 1000, name: '  ' }],
      ['a name over 200 characters', { amount: 1000, name: 'x'.repeat(201) }],
    ])('refuses %s', async (_label, extra) => {
      const orderId = await d.newOrder();

      await d.post(orderId, body(extra)).expect(400);

      expect(await d.rows(orderId)).toHaveLength(0);
      expect(await d.planRows(orderId)).toHaveLength(0);
    });
  });

  describe('the order total and the order status (409)', () => {
    it('refuses a sum over the order total with the remaining room in the message', async () => {
      const orderId = await d.newOrder({ total: 1_000_000 });
      await d.milestone(orderId, body({ amount: 700000 }));

      const res = await d.post(orderId, body({ amount: 300001 })).expect(409);

      expect((res.body as { message: string }).message).toBe(EXCEED(300000));
      await d.post(orderId, body({ amount: 300000 })).expect(201);
      expect(await amounts(orderId)).toEqual(['700000', '300000']);
    });

    it('refuses a percent that no longer fits once amounts took the room', async () => {
      const orderId = await d.newOrder({ total: 1_000_000 });
      await d.milestone(orderId, body({ amount: 900000 }));

      const res = await d.post(orderId, body({ percent: 20 })).expect(409);

      expect((res.body as { message: string }).message).toBe(EXCEED(100000));
    });

    it('refuses a new milestone on a cancelled order and writes nothing', async () => {
      const orderId = await d.newOrder({ status: 'cancelled' });

      await d.post(orderId, body({ amount: 1000 })).expect(409);

      expect(await d.rows(orderId)).toHaveLength(0);
      expect(await d.planRows(orderId)).toHaveLength(0);
    });

    it('answers 404 for an order that does not exist', async () => {
      await d.post(2147483000, body({ amount: 1000 })).expect(404);
    });
  });

  describe('the plan header', () => {
    it('is created once with the order snapshot by the first milestone and reused by the second', async () => {
      const orderId = await d.newOrder({ total: 1_000_001 });
      expect(await d.planRows(orderId)).toHaveLength(0);

      await d.milestone(orderId, body({ percent: 10 }));
      const [plan] = await d.planRows(orderId);
      expect(plan).toMatchObject({
        order_total: '1000001.00',
        project_name: 'Dự án spec',
      });
      expect(plan.order_code).toMatch(/^DH_/);
      expect(plan.customer_name).toMatch(/^Khách /);

      await d.milestone(orderId, body({ percent: 20 }));
      expect(await d.planRows(orderId)).toHaveLength(1);
    });
  });

  describe('PATCH and DELETE', () => {
    it('edits the name, the due date and the amount', async () => {
      const orderId = await d.newOrder({ total: 1_000_000 });
      const { id } = await d.milestone(orderId, body({ percent: 30 }));

      const res = await d
        .patch(id, { name: 'Đợt cọc', dueDate: '2031-07-15', amount: 123456 })
        .expect(200);

      expect(res.body).toEqual({
        id,
        orderId,
        name: 'Đợt cọc',
        percent: null,
        amount: 123456,
        dueDate: '2031-07-15',
      });
    });

    it('converts a patched percent and leaves the rest untouched', async () => {
      const orderId = await d.newOrder({ total: 1_000_001 });
      const { id } = await d.milestone(orderId, body({ amount: 1000 }));

      const res = await d.patch(id, { percent: 30 }).expect(200);

      expect(res.body).toMatchObject({
        percent: 30,
        amount: 300000,
        name: 'Đợt 1',
      });
    });

    it('refuses both percent and amount, and an amount over the room (the milestone itself is not counted twice)', async () => {
      const orderId = await d.newOrder({ total: 1_000_000 });
      const { id } = await d.milestone(orderId, body({ amount: 600000 }));
      await d.milestone(orderId, body({ amount: 300000 }));

      await d.patch(id, { percent: 10, amount: 1000 }).expect(400);
      const over = await d.patch(id, { amount: 700001 }).expect(409);
      expect((over.body as { message: string }).message).toBe(EXCEED(700000));
      await d.patch(id, { amount: 700000 }).expect(200);
    });

    it('treats a null percent or amount as not sent: nothing changes, never a 500 or 409', async () => {
      const orderId = await d.newOrder({ total: 1_000_000 });
      const { id } = await d.milestone(orderId, body({ amount: 1000 }));

      for (const extra of [{ percent: null }, { amount: null }]) {
        const res = await d.patch(id, { name: 'Đổi', ...extra }).expect(200);
        expect(res.body).toMatchObject({ name: 'Đổi', amount: 1000 });
      }
    });

    it('takes the remainder when a PATCH brings the percents to 100, leaving the edited milestone out of the others', async () => {
      const orderId = await d.newOrder({ total: 1_000_001 });
      const first = await d.milestone(orderId, body({ percent: 30 }));
      const second = await d.milestone(orderId, body({ percent: 50 }));

      const res = await d.patch(second.id, { percent: 70 }).expect(200);

      expect(res.body).toMatchObject({ percent: 70, amount: 700001 });
      expect(await amounts(orderId)).toEqual(['300000', '700001']);
      // Editing the first back to a plain figure leaves the second as it was.
      await d.patch(first.id, { percent: 20 }).expect(200);
      expect(await amounts(orderId)).toEqual(['200000', '700001']);
    });

    it('answers the same 404 for a missing milestone and one of another owner', async () => {
      const orderId = await d.newOrder({ owner: 'sales_a' });
      const { id } = await d.milestone(orderId, body({ amount: 1000 }));
      const missing = await d.patch(2147483000, { name: 'x' }).expect(404);

      await d.withGrant('salesB', RECEIVABLE_MANAGE, async () => {
        const hidden = await d.patch(id, { name: 'x' }, 'salesB').expect(404);
        expect(hidden.body).toEqual(missing.body);
        const hiddenDelete = await d.del(id, 'salesB').expect(404);
        expect(hiddenDelete.body).toMatchObject({
          message: (missing.body as { message: string }).message,
        });
      });
    });

    it('answers 404 for a missing milestone and 409 on a cancelled order', async () => {
      await d.patch(2147483000, { name: 'x' }).expect(404);
      const orderId = await d.newOrder({ total: 1_000_000 });
      const { id } = await d.milestone(orderId, body({ amount: 1000 }));
      await d.setOrderStatus(orderId, 'cancelled');

      await d.patch(id, { name: 'Đổi tên' }).expect(409);
      await d.del(id).expect(409);
    });

    it('soft-deletes: the row stays flagged, leaves the sum, and a second delete is 404', async () => {
      const orderId = await d.newOrder({ total: 1_000_000 });
      const { id } = await d.milestone(orderId, body({ amount: 1_000_000 }));
      await d.post(orderId, body({ amount: 1 })).expect(409);

      await d.del(id).expect(204);

      const rows = await d.rows(orderId);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ id, is_deleted: true });
      await d.post(orderId, body({ amount: 1_000_000 })).expect(201);
      await d.del(id).expect(404);
      await d.patch(id, { name: 'x' }).expect(404);
    });

    it('refuses an amount or percent below what is invoiced, and accepts exactly the invoiced amount', async () => {
      const { orderId, milestoneId } = await d.funded({
        amount: 1_000_000,
        invoiced: 600_000,
      });

      const below = await d.patch(milestoneId, { amount: 599_999 }).expect(409);
      expect((below.body as { message: string }).message).toContain(
        'invoiced: 600000',
      );
      await d.patch(milestoneId, { percent: 50 }).expect(409);
      await d.patch(milestoneId, { amount: 600_000 }).expect(200);
      expect((await d.rows(orderId))[0].amount).toBe('600000');
      // A name edit never meets the invoiced amount.
      await d.patch(milestoneId, { name: 'Đổi tên' }).expect(200);
    });

    it('ignores a voided invoice when it checks a lower amount', async () => {
      const { milestoneId, invoiceId } = await d.funded({
        amount: 1_000_000,
        invoiced: 600_000,
      });
      await d.voidInvoice(invoiceId as number).expect(200);

      await d.patch(milestoneId, { amount: 100_000 }).expect(200);
    });

    it('refuses to delete a milestone with a live collection or invoice', async () => {
      const { orderId, milestoneId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1_000_000,
      });
      await d.del(milestoneId).expect(409);
      await d.collect(milestoneId, d.collectionBody(1000)).expect(201);
      await d.del(milestoneId).expect(409);

      expect((await d.rows(orderId))[0].is_deleted).toBe(false);
    });

    it('deletes once every child is voided: soft delete, no foreign key error, children stay readable', async () => {
      const { orderId, milestoneId, invoiceId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1_000_000,
      });
      const collected = await d
        .collect(milestoneId, d.collectionBody(1000))
        .expect(201);
      await d.del(milestoneId).expect(409);
      await d.voidCollection((collected.body as { id: number }).id).expect(200);
      await d.del(milestoneId).expect(409);
      await d.voidInvoice(invoiceId as number).expect(200);

      await d.del(milestoneId).expect(204);

      expect((await d.rows(orderId))[0]).toMatchObject({
        id: milestoneId,
        is_deleted: true,
      });
      const children = await d.children(milestoneId);
      expect(children.invoices).toHaveLength(1);
      expect(children.collections).toHaveLength(1);
      expect(await d.sums(milestoneId)).toEqual({
        invoiced: '0',
        collected: '0',
      });
      // The deleted milestone has left the order total's sum.
      await d.post(orderId, body({ amount: 1_000_000 })).expect(201);
    });

    it('keeps the plan header when the last milestone goes', async () => {
      const orderId = await d.newOrder();
      const { id } = await d.milestone(orderId, body({ amount: 1000 }));

      await d.del(id).expect(204);

      expect(await d.planRows(orderId)).toHaveLength(1);
      await d.milestone(orderId, body({ amount: 1000 }));
      expect(await d.planRows(orderId)).toHaveLength(1);
    });
  });
});
