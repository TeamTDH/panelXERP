import { DataSource } from 'typeorm';

import { queuedBehind } from '@kernel/shared/testing/queued-behind.helper-spec';

import {
  OrderFinancePort,
  type FinanceScope,
} from '@plugins/sales/_shared/ports/order-finance.port';
import {
  orderMaterialFixture,
  type OrderMaterialFixture,
} from '@plugins/sales/_shared/ports/order-material-fixture.helper-spec';

const describeWithDatabase =
  process.env.SKIP_DB_SPECS === '1' ? describe.skip : describe;

describeWithDatabase('OrderFinancePort (real Postgres)', () => {
  jest.setTimeout(60_000);

  let dataSource: DataSource;
  let fixture: OrderMaterialFixture;
  const port = new OrderFinancePort();

  beforeAll(async () => {
    dataSource = new DataSource({
      type: 'postgres',
      url: process.env.DATABASE_URL,
      host: process.env.DB_HOST,
      port: parseInt(process.env.DB_PORT || '5432', 10),
      username: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      entities: [],
      extra: { max: 10 },
    });
    try {
      await dataSource.initialize();
    } catch (error: unknown) {
      throw new Error(
        `Postgres is unreachable (${error instanceof Error ? error.message : String(error)}). Run inside the compose backend container, or set SKIP_DB_SPECS=1 to skip these checks.`,
      );
    }
    fixture = orderMaterialFixture(dataSource);
  });

  afterAll(async () => {
    if (!dataSource?.isInitialized) return;
    await fixture.cleanup();
    await dataSource.destroy();
  });

  const orderOf = (status = 'open') =>
    fixture.createOrder({
      ownerUsername: 'sales_a',
      status,
      panels: [{ tag: 'MSB-01', quantity: 1, bomLines: [] }],
    });

  it('reads the header with the total as numeric text', async () => {
    const orderId = await orderOf('in_production');
    await dataSource.query(
      `UPDATE sales_orders SET total = 1000001 WHERE id = $1`,
      [orderId],
    );

    const order = await dataSource.transaction((manager) =>
      port.lockForFinance(manager, orderId),
    );

    expect(order).toMatchObject({
      id: orderId,
      status: 'in_production',
      total: '1000001.00',
      projectName: 'Dự án spec',
    });
    expect(order?.code).toMatch(/^DH_/);
    expect(order?.customerName).toMatch(/^Khách /);
  });

  it('answers null for an order that does not exist or is deleted', async () => {
    const orderId = await orderOf();
    await dataSource.query(
      `UPDATE sales_orders SET is_deleted = true WHERE id = $1`,
      [orderId],
    );

    const [gone, unknown] = await dataSource.transaction(async (manager) => [
      await port.lockForFinance(manager, orderId),
      await port.lockForFinance(manager, 2147483000),
    ]);

    expect(gone).toBeNull();
    expect(unknown).toBeNull();
  });

  it('holds the order row: a second transaction UPDATE waits behind it', async () => {
    const orderId = await orderOf();
    let heldUntil = 0;
    const holdWithPort = () =>
      dataSource.transaction(async (manager) => {
        await port.lockForFinance(manager, orderId);
        await new Promise((resolve) => setTimeout(resolve, 300));
        heldUntil = Date.now();
      });
    const update = async () => {
      await dataSource.query(
        `UPDATE sales_orders SET updated_at = NOW() WHERE id = $1`,
        [orderId],
      );
      return Date.now();
    };

    // The port's transaction queues first and takes the row once the holder lets go; the UPDATE
    // queues behind it and may finish only after the port's transaction has held the row.
    const [held, updated] = await queuedBehind<number | void>(
      dataSource,
      `SELECT id FROM sales_orders WHERE id = $1 FOR UPDATE`,
      [orderId],
      [holdWithPort, update],
    );

    expect(held.status).toBe('fulfilled');
    expect(updated.status).toBe('fulfilled');
    expect(
      (updated as PromiseFulfilledResult<number>).value,
    ).toBeGreaterThanOrEqual(heldUntil);
  });
  describe('getHeader', () => {
    it('reads the same header without taking the lock, and answers null for a missing order', async () => {
      const orderId = await orderOf('delivered');
      const holder = dataSource.createQueryRunner();
      await holder.connect();
      await holder.startTransaction();
      try {
        await port.lockForFinance(holder.manager, orderId);

        // A reader on another connection is not held up by the lock above.
        const header = await dataSource.transaction((manager) =>
          port.getHeader(manager, orderId),
        );

        expect(header).toMatchObject({
          id: orderId,
          status: 'delivered',
          total: '1080000.00',
        });
        expect(
          await dataSource.transaction((manager) =>
            port.getHeader(manager, 2147483000),
          ),
        ).toBeNull();
      } finally {
        await holder.rollbackTransaction();
        await holder.release();
      }
    });
  });

  describe('listUnplanned', () => {
    const find = (
      search: string,
      scope: FinanceScope,
      extra: { excludeOrderIds?: number[]; skip?: number; take?: number } = {},
    ) =>
      dataSource.transaction((manager) =>
        port.listUnplanned(
          manager,
          { search, excludeOrderIds: [], skip: 0, take: 50, ...extra },
          scope,
        ),
      );
    const tagged = async (status: string, owner = 'sales_a', label = '') => {
      const id = await fixture.createOrder({
        ownerUsername: owner,
        status,
        panels: [{ tag: 'MSB-01', quantity: 1, bomLines: [] }],
      });
      await dataSource.query(
        `UPDATE sales_orders SET project_name = $2 WHERE id = $1`,
        [id, projectOf(label)],
      );
      return id;
    };
    const ALL: FinanceScope = { kind: 'all' };
    const projectOf = (label: string) => `Cầu Giấy ${fixture.tag} ${label}`;

    it('lists every status but cancelled, newest first, with the owner name', async () => {
      const ids = [];
      for (const status of [
        'open',
        'in_production',
        'delivered',
        'completed',
      ]) {
        ids.push(await tagged(status, 'sales_a', 'statuses'));
      }
      await tagged('cancelled', 'sales_a', 'statuses');

      const { rows, count } = await find(
        `cau giay ${fixture.tag} statuses`,
        ALL,
      );

      expect(rows.map((row) => row.id)).toEqual([...ids].reverse());
      expect(count).toBe(4);
      expect(rows[0].salesOwnerName).toEqual(expect.any(String));
      expect(rows[0].total).toBe('1080000.00');
    });

    it('leaves out the excluded orders and matches accent-insensitively', async () => {
      const kept = await tagged('open', 'sales_a', 'exclude');
      const left = await tagged('open', 'sales_a', 'exclude');

      const { rows } = await find(`cau giay ${fixture.tag} exclude`, ALL, {
        excludeOrderIds: [left],
      });

      expect(rows.map((row) => row.id)).toEqual([kept]);
    });

    it('pages the rows and counts the whole result', async () => {
      await tagged('open', 'sales_a', 'paging');
      await tagged('open', 'sales_a', 'paging');
      await tagged('open', 'sales_a', 'paging');

      const { rows, count } = await find(
        `cau giay ${fixture.tag} paging`,
        ALL,
        {
          skip: 2,
          take: 2,
        },
      );

      expect(rows).toHaveLength(1);
      expect(count).toBe(3);
    });

    it('reaches only the orders the owner has now, and none for the none scope', async () => {
      const mine = await tagged('open', 'sales_a', 'scope');
      const theirs = await tagged('open', 'sales_b', 'scope');
      const [{ id: salesA }]: Array<{ id: number }> = await dataSource.query(
        `SELECT id FROM users WHERE username = 'sales_a'`,
      );

      const owned = await find(`cau giay ${fixture.tag} scope`, {
        kind: 'owner',
        userId: salesA,
      });
      const none = await find(`cau giay ${fixture.tag} scope`, {
        kind: 'none',
      });

      const ids = owned.rows.map((row) => row.id);
      expect(ids).toContain(mine);
      expect(ids).not.toContain(theirs);
      expect(none).toEqual({ rows: [], count: 0 });
    });
  });
});
