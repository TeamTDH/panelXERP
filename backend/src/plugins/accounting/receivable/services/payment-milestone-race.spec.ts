import { queuedBehind } from '@kernel/shared/testing/queued-behind.helper-spec';

import {
  describeWithDatabase,
  openReceivableHarness,
  type ReceivableHarness,
} from '@plugins/accounting/receivable/receivable-db.helper-spec';
import { OrderProductionPort } from '@plugins/sales/_shared/ports/order-production.port';

const ORDER_LOCK = `SELECT id FROM sales_orders WHERE id = $1 FOR UPDATE`;
const body = (amount: number) => ({
  name: 'Đợt',
  amount,
  dueDate: '2031-06-30',
});

/**
 * Milestone writes against each other and against an order cancel at the same moment, on the
 * real Postgres of the compose stack. A holder keeps the order row while every contender
 * queues behind it, so they run one after the other in the order they were started; each must
 * see what the one before committed.
 */
describeWithDatabase('Payment milestone races (real Postgres)', () => {
  jest.setTimeout(120_000);

  let d: ReceivableHarness;

  beforeAll(async () => {
    d = await openReceivableHarness();
  });

  afterAll(async () => {
    await d?.close();
  });

  const race = async (
    orderId: number,
    contenders: Array<() => Promise<number>>,
  ) =>
    (await queuedBehind(d.dataSource, ORDER_LOCK, [orderId], contenders)).map(
      (outcome) => (outcome.status === 'fulfilled' ? outcome.value : -1),
    );
  /** A contender: the request is built and sent only when the race starts it. */
  const status = (send: () => PromiseLike<{ status: number }>) => async () =>
    (await send()).status;

  it('lets exactly one of two creates that together exceed the total win', async () => {
    const orderId = await d.newOrder({ total: 1_000_000 });

    const results = await race(orderId, [
      status(() => d.post(orderId, body(600000))),
      status(() => d.post(orderId, body(600000))),
    ]);

    expect(results).toEqual([201, 409]);
    expect(await d.rows(orderId)).toHaveLength(1);
    expect(await d.planRows(orderId)).toHaveLength(1);
  });

  it('writes one plan header when two first milestones are queued for one order', async () => {
    const orderId = await d.newOrder({ total: 1_000_000 });

    const results = await race(orderId, [
      status(() => d.post(orderId, body(100000))),
      status(() => d.post(orderId, body(100000))),
    ]);

    expect(results).toEqual([201, 201]);
    expect(await d.planRows(orderId)).toHaveLength(1);
  });

  it('refuses a create queued behind an order cancel (cancel first)', async () => {
    const orderId = await d.newOrder();
    const cancel = async () => {
      await d.dataSource.transaction(async (manager) => {
        await d.app
          .get(OrderProductionPort)
          .moveStatus(manager, orderId, 'open', 'cancelled');
      });
      return 200;
    };

    const results = await race(orderId, [
      cancel,
      status(() => d.post(orderId, body(1000))),
    ]);

    expect(results).toEqual([200, 409]);
    expect(await d.rows(orderId)).toHaveLength(0);
  });

  it('lets a create queued ahead of the cancel succeed (create first)', async () => {
    const orderId = await d.newOrder();
    const cancel = async () => {
      await d.dataSource.transaction(async (manager) => {
        await d.app
          .get(OrderProductionPort)
          .moveStatus(manager, orderId, 'open', 'cancelled');
      });
      return 200;
    };

    const results = await race(orderId, [
      status(() => d.post(orderId, body(1000))),
      cancel,
    ]);

    expect(results).toEqual([201, 200]);
    expect(await d.rows(orderId)).toHaveLength(1);
  });
});
