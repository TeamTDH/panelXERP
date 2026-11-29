import { DataSource } from 'typeorm';

import { queuedBehind } from '@kernel/shared/testing/queued-behind.helper-spec';

import { OrderFinancePort } from '@plugins/sales/_shared/ports/order-finance.port';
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
});
