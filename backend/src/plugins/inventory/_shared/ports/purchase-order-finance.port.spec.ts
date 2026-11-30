import { randomBytes } from 'crypto';

import { DataSource } from 'typeorm';

import { queuedBehind } from '@kernel/shared/testing/queued-behind.helper-spec';

import { PurchaseOrderFinancePort } from '@plugins/inventory/_shared/ports/purchase-order-finance.port';

const describeWithDatabase =
  process.env.SKIP_DB_SPECS === '1' ? describe.skip : describe;

describeWithDatabase('PurchaseOrderFinancePort (real Postgres)', () => {
  jest.setTimeout(60_000);

  let dataSource: DataSource;
  let creatorId: number;
  const port = new PurchaseOrderFinancePort();
  const tag = `PF${randomBytes(4).toString('hex')}`;
  const orderIds: number[] = [];
  const supplierIds: number[] = [];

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
    const [user]: Array<{ id: number }> = await dataSource.query(
      `SELECT id FROM users WHERE username = 'purchasing'`,
    );
    creatorId = user.id;
  });

  afterAll(async () => {
    if (!dataSource?.isInitialized) return;
    await dataSource.query(`DELETE FROM purchase_orders WHERE id = ANY($1)`, [
      orderIds,
    ]);
    await dataSource.query(`DELETE FROM suppliers WHERE id = ANY($1)`, [
      supplierIds,
    ]);
    await dataSource.destroy();
  });

  const orderOf = async (status = 'approved', total = 1_500_000) => {
    const [supplier]: Array<{ id: number }> = await dataSource.query(
      `INSERT INTO suppliers (code, name) VALUES ($1, $2) RETURNING id`,
      [`${tag}-S${supplierIds.length + 1}`, `Nhà cung cấp ${tag}`],
    );
    supplierIds.push(supplier.id);
    const [order]: Array<{ id: number }> = await dataSource.query(
      `INSERT INTO purchase_orders (code, supplier_id, vat_rate, subtotal, vat_amount, total, status, created_by)
       VALUES ($1, $2, 8, $3, 0, $3, $4::purchase_order_status, $5) RETURNING id`,
      [`${tag}-P${orderIds.length + 1}`, supplier.id, total, status, creatorId],
    );
    orderIds.push(order.id);
    return { orderId: order.id, supplierId: supplier.id };
  };

  it('reads the header with the total as text, the supplier name and the creator', async () => {
    const { orderId, supplierId } = await orderOf('partially_received');

    const order = await dataSource.transaction((manager) =>
      port.lockForPayable(manager, orderId),
    );

    expect(order).toEqual({
      id: orderId,
      code: expect.stringMatching(new RegExp(`^${tag}-P`)) as string,
      status: 'partially_received',
      supplierId,
      supplierName: `Nhà cung cấp ${tag}`,
      total: '1500000',
      createdBy: creatorId,
    });
  });

  it('answers null for an order that does not exist or is deleted', async () => {
    const { orderId } = await orderOf();
    await dataSource.query(
      `UPDATE purchase_orders SET is_deleted = true WHERE id = $1`,
      [orderId],
    );

    const [gone, unknown] = await dataSource.transaction(async (manager) => [
      await port.lockForPayable(manager, orderId),
      await port.lockForPayable(manager, 2147483000),
    ]);

    expect(gone).toBeNull();
    expect(unknown).toBeNull();
  });

  it('holds the order header: a second transaction UPDATE waits behind it', async () => {
    const { orderId } = await orderOf();
    let heldUntil = 0;
    const holdWithPort = () =>
      dataSource.transaction(async (manager) => {
        await port.lockForPayable(manager, orderId);
        await new Promise((resolve) => setTimeout(resolve, 300));
        heldUntil = Date.now();
      });
    const update = async () => {
      await dataSource.query(
        `UPDATE purchase_orders SET updated_at = NOW() WHERE id = $1`,
        [orderId],
      );
      return Date.now();
    };

    // The port's transaction queues first and takes the header once the holder lets go; the
    // UPDATE queues behind it and may finish only after the port's transaction held the header.
    const [held, updated] = await queuedBehind<number | void>(
      dataSource,
      `SELECT id FROM purchase_orders WHERE id = $1 FOR UPDATE`,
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
