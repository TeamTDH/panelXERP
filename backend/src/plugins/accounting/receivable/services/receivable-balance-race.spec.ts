import { queuedBehind } from '@kernel/shared/testing/queued-behind.helper-spec';

import {
  describeWithDatabase,
  openReceivableHarness,
  type ReceivableHarness,
} from '@plugins/accounting/receivable/receivable-db.helper-spec';

const ORDER_LOCK = `SELECT id FROM sales_orders WHERE id = $1 FOR UPDATE`;

/**
 * Invoice, collection, void and milestone writes against each other at the same moment, on the
 * real Postgres of the compose stack. A holder keeps one row while every contender queues behind
 * it, so they run one after the other in the order they were started; each must see what the
 * one before committed.
 */
describeWithDatabase('Receivable balance races (real Postgres)', () => {
  jest.setTimeout(120_000);

  let d: ReceivableHarness;

  beforeAll(async () => {
    d = await openReceivableHarness();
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
  const onOrder = (orderId: number, contenders: Array<() => Promise<number>>) =>
    race(ORDER_LOCK, orderId, contenders);
  /** A contender: the request is built and sent only when the race starts it. */
  const status = (send: () => PromiseLike<{ status: number }>) => async () =>
    (await send()).status;

  it('lets exactly one of two collections that each exceed half the remaining balance win', async () => {
    const { orderId, milestoneId } = await d.funded({
      amount: 1_000_000,
      invoiced: 1_000_000,
    });

    const results = await onOrder(orderId, [
      status(() => d.collect(milestoneId, d.collectionBody(600_000))),
      status(() => d.collect(milestoneId, d.collectionBody(600_000))),
    ]);

    expect(results).toEqual([201, 409]);
    expect((await d.sums(milestoneId)).collected).toBe('600000');
  });

  describe('a collection against the void of the invoice it relies on', () => {
    it('never leaves collected above invoiced: void first', async () => {
      const { orderId, milestoneId, invoiceId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1_000_000,
      });

      const results = await onOrder(orderId, [
        status(() => d.voidInvoice(invoiceId as number)),
        status(() => d.collect(milestoneId, d.collectionBody(500_000))),
      ]);

      expect(results).toEqual([200, 409]);
      const sums = await d.sums(milestoneId);
      expect(sums).toEqual({ invoiced: '0', collected: '0' });
    });

    it('never leaves collected above invoiced: collection first', async () => {
      const { orderId, milestoneId, invoiceId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1_000_000,
      });

      const results = await onOrder(orderId, [
        status(() => d.collect(milestoneId, d.collectionBody(500_000))),
        status(() => d.voidInvoice(invoiceId as number)),
      ]);

      expect(results).toEqual([201, 409]);
      expect(await d.sums(milestoneId)).toEqual({
        invoiced: '1000000',
        collected: '500000',
      });
    });
  });

  describe('two invoices with one number', () => {
    it('stores one and refuses the other', async () => {
      const { orderId, milestoneId } = await d.funded({ amount: 1_000_000 });
      const number = d.no('RACE');

      const results = await onOrder(orderId, [
        status(() =>
          d.invoice(milestoneId, d.invoiceBody(1000, { invoiceNo: number })),
        ),
        status(() =>
          d.invoice(milestoneId, d.invoiceBody(1000, { invoiceNo: number })),
        ),
      ]);

      expect(results).toEqual([201, 409]);
      expect((await d.children(milestoneId)).invoices).toHaveLength(1);
    });

    it('is held back by the unique index when a second live invoice is written around the service', async () => {
      const { orderId, milestoneId, invoiceId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1000,
      });
      const [{ invoice_no: number }]: Array<{ invoice_no: string }> =
        await d.dataSource.query(
          `SELECT invoice_no FROM customer_invoices WHERE id = $1`,
          [invoiceId],
        );

      await expect(
        d.dataSource.query(
          `INSERT INTO customer_invoices (milestone_id, order_id, invoice_no, invoice_date, amount)
           VALUES ($1, $2, $3, '2026-01-15', 1000)`,
          [milestoneId, orderId, number.toLowerCase()],
        ),
      ).rejects.toMatchObject({ code: '23505' });
    });
  });

  describe('the same value written on two different orders', () => {
    /**
     * Both contenders pass the checks (neither value exists yet) and queue at the foreign key
     * on the acting user, which the holder keeps. Released together, one insert commits and the
     * other meets the unique index through the service.
     */
    const throughTheUniqueIndex = async (
      send: Array<() => PromiseLike<{ status: number; body: unknown }>>,
    ) => {
      const answers: Array<{ status: number; body: unknown }> = [];
      const results = await race(
        `SELECT id FROM users WHERE id = $1 FOR UPDATE`,
        d.actorId('accountant'),
        send.map((request) => async () => {
          const answer = await request();
          answers.push(answer);
          return answer.status;
        }),
      );
      return { results: [...results].sort(), answers };
    };

    it('stores one invoice and refuses the other with the number message instead of a server error', async () => {
      const first = await d.funded({ amount: 1_000_000 });
      const second = await d.funded({ amount: 1_000_000 });
      const number = d.no('CROSS');

      const { results, answers } = await throughTheUniqueIndex([
        () =>
          d.invoice(
            first.milestoneId,
            d.invoiceBody(1000, { invoiceNo: number }),
          ),
        () =>
          d.invoice(
            second.milestoneId,
            d.invoiceBody(1000, { invoiceNo: number }),
          ),
      ]);

      expect(results).toEqual([201, 409]);
      expect(
        answers.find((answer) => answer.status === 409)?.body,
      ).toMatchObject({ message: 'Invoice number already recorded' });
      const stored =
        (await d.children(first.milestoneId)).invoices.length +
        (await d.children(second.milestoneId)).invoices.length;
      expect(stored).toBe(1);
    });

    it('stores one collection and refuses the other with the request id message instead of a server error', async () => {
      const first = await d.funded({ amount: 1_000_000, invoiced: 1_000_000 });
      const second = await d.funded({ amount: 1_000_000, invoiced: 1_000_000 });
      const body = d.collectionBody(1000);

      const { results, answers } = await throughTheUniqueIndex([
        () => d.collect(first.milestoneId, body),
        () => d.collect(second.milestoneId, body),
      ]);

      expect(results).toEqual([201, 409]);
      expect(
        answers.find((answer) => answer.status === 409)?.body,
      ).toMatchObject({ message: 'Request id already used' });
      const stored =
        (await d.children(first.milestoneId)).collections.length +
        (await d.children(second.milestoneId)).collections.length;
      expect(stored).toBe(1);
    });
  });

  it('refuses an invoice queued behind the delete of its milestone with a 404 and writes nothing', async () => {
    const { orderId, milestoneId } = await d.funded({ amount: 1_000_000 });

    const results = await onOrder(orderId, [
      status(() => d.del(milestoneId)),
      status(() => d.invoice(milestoneId, d.invoiceBody(1000))),
    ]);

    expect(results).toEqual([204, 404]);
    expect((await d.children(milestoneId)).invoices).toHaveLength(0);
  });

  describe('a milestone amount edit against an invoice', () => {
    it('never leaves invoiced above the amount: invoice first', async () => {
      const { orderId, milestoneId } = await d.funded({ amount: 1_000_000 });

      const results = await onOrder(orderId, [
        status(() => d.invoice(milestoneId, d.invoiceBody(800_000))),
        status(() => d.patch(milestoneId, { amount: 500_000 })),
      ]);

      expect(results).toEqual([201, 409]);
      expect((await d.sums(milestoneId)).invoiced).toBe('800000');
      expect((await d.rows(orderId))[0].amount).toBe('1000000');
    });

    it('never leaves invoiced above the amount: edit first', async () => {
      const { orderId, milestoneId } = await d.funded({ amount: 1_000_000 });

      const results = await onOrder(orderId, [
        status(() => d.patch(milestoneId, { amount: 500_000 })),
        status(() => d.invoice(milestoneId, d.invoiceBody(800_000))),
      ]);

      expect(results).toEqual([200, 409]);
      expect((await d.sums(milestoneId)).invoiced).toBe('0');
      expect((await d.rows(orderId))[0].amount).toBe('500000');
    });
  });

  describe('a milestone delete against a collection', () => {
    it('lets the delete win on a milestone with nothing invoiced and leaves no collection on it', async () => {
      const { orderId, milestoneId } = await d.funded({ amount: 1_000_000 });

      const results = await onOrder(orderId, [
        status(() => d.del(milestoneId)),
        status(() => d.collect(milestoneId, d.collectionBody(1000))),
      ]);

      expect(results).toEqual([204, 404]);
      expect((await d.children(milestoneId)).collections).toHaveLength(0);
      expect((await d.rows(orderId))[0].is_deleted).toBe(true);
    });

    it('lets the collection win on an invoiced milestone and refuses the delete', async () => {
      const { orderId, milestoneId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1_000_000,
      });

      const results = await onOrder(orderId, [
        status(() => d.collect(milestoneId, d.collectionBody(1000))),
        status(() => d.del(milestoneId)),
      ]);

      expect(results).toEqual([201, 409]);
      expect((await d.rows(orderId))[0].is_deleted).toBe(false);
      expect((await d.sums(milestoneId)).collected).toBe('1000');
    });
  });

  it('makes a collection wait while the milestone row is held FOR SHARE, and completes it after release', async () => {
    const { milestoneId } = await d.funded({
      amount: 1_000_000,
      invoiced: 1_000_000,
    });

    // The holder keeps the row the way a reminder pass would; the collection reaches its own
    // milestone lock and queues behind it before the holder lets go.
    const results = await race(
      `SELECT id FROM payment_milestones WHERE id = $1 FOR SHARE`,
      milestoneId,
      [status(() => d.collect(milestoneId, d.collectionBody(1000)))],
    );

    expect(results).toEqual([201]);
    expect((await d.sums(milestoneId)).collected).toBe('1000');
  });
});
