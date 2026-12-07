import { DataSource } from 'typeorm';

import {
  orderMaterialFixture,
  type OrderMaterialFixture,
} from '@plugins/sales/_shared/ports/order-material-fixture.helper-spec';
import { EstimateService } from '@plugins/sales/estimate/services/estimate.service';

const describeWithDatabase =
  process.env.SKIP_DB_SPECS === '1' ? describe.skip : describe;

describeWithDatabase('EstimateService.listNotInCatalog (real Postgres)', () => {
  let dataSource: DataSource;
  let fixture: OrderMaterialFixture;
  let service: EstimateService;
  let itemId: number;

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
    });
    try {
      await dataSource.initialize();
    } catch (error: unknown) {
      throw new Error(
        `Postgres is unreachable (${error instanceof Error ? error.message : String(error)}). Run inside the compose backend container, or set SKIP_DB_SPECS=1 to skip these checks.`,
      );
    }
    // The list reads through the data source only, so the other collaborators are not needed.
    service = new EstimateService(
      ...([
        {},
        {},
        {},
        dataSource,
        {},
        {},
        {},
        {},
        {},
        { registerItemCheck: jest.fn() },
      ] as ConstructorParameters<typeof EstimateService>),
    );
    fixture = orderMaterialFixture(dataSource);
    const [item]: Array<{ id: number }> = await dataSource.query(
      `INSERT INTO items (code, name, item_group, unit) VALUES ($1, 'Listed item', 'other', 'Cái')
       RETURNING id`,
      [`${fixture.tag}-I`],
    );
    itemId = item.id;
  });

  afterAll(async () => {
    if (!dataSource?.isInitialized) return;
    await fixture.cleanup();
    await dataSource.query(`DELETE FROM items WHERE id = $1`, [itemId]);
    await dataSource.destroy();
  });

  it('lists only the lines with no catalog item, with their estimate and request codes', async () => {
    await fixture.createOrder({
      ownerUsername: 'sales_a',
      panels: [
        {
          tag: 'MSB-01',
          quantity: 1,
          bomLines: [
            {
              itemId,
              itemCode: `${fixture.tag}-I`,
              quantity: '3',
              estimateUnitCost: '1000',
            },
            {
              itemId: null,
              itemCode: '',
              quantity: '7',
              estimateUnitCost: '0',
            },
          ],
        },
      ],
    });

    const mine = (await service.listNotInCatalog()).filter((line) =>
      line.estimateCode.includes(fixture.tag),
    );

    // Oracle: the one free line is listed; the catalog line is not.
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({
      itemName: 'Material spec item',
      itemUnit: 'Cái',
      quantity: 7,
    });
    expect(mine[0].requestCode).toContain(fixture.tag);
    expect(mine[0].estimateId).toEqual(expect.any(Number));
  });

  it.each([
    [
      'its estimate has a newer revision',
      `UPDATE sales_estimates SET latest_revision = 2 WHERE code = $1`,
    ],
    [
      'its estimate is deleted',
      `UPDATE sales_estimates SET is_deleted = true WHERE code = $1`,
    ],
    [
      'its request is deleted',
      `UPDATE sales_requests SET is_deleted = true
       WHERE id = (SELECT request_id FROM sales_estimates WHERE code = $1)`,
    ],
  ])('drops a free line once %s', async (_label, mutation) => {
    await fixture.createOrder({
      ownerUsername: 'sales_a',
      panels: [
        {
          tag: 'MSB-02',
          quantity: 1,
          bomLines: [
            {
              itemId: null,
              itemCode: '',
              quantity: '2',
              estimateUnitCost: '0',
            },
          ],
        },
      ],
    });
    const mineNow = async () =>
      (await service.listNotInCatalog()).filter((line) =>
        line.estimateCode.includes(fixture.tag),
      );
    const before = await mineNow();
    // Newest first, so the first of this run's lines is the one just created.
    const target = before[0];
    expect(target).toBeDefined();

    await dataSource.query(mutation, [target.estimateCode]);

    expect((await mineNow()).some((line) => line.id === target.id)).toBe(false);
  });

  it('carries no money field', async () => {
    const lines = await service.listNotInCatalog();
    for (const line of lines) {
      expect(Object.keys(line)).not.toEqual(
        expect.arrayContaining(['unitCost']),
      );
      expect(Object.keys(line)).not.toEqual(expect.arrayContaining(['amount']));
    }
  });
});
