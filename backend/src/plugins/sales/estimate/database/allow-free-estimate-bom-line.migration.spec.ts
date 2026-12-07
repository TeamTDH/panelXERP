import { DataSource, type QueryRunner } from 'typeorm';

import { AllowFreeEstimateBomLine1796101234567 } from '@plugins/sales/estimate/database/migrations/1796101234567-allow-free-estimate-bom-line';

const describeWithDatabase =
  process.env.SKIP_DB_SPECS === '1' ? describe.skip : describe;

/**
 * Runs against a copy of the table in a schema of its own, inside a transaction that is always
 * rolled back, so the real table is never touched (same approach as the pricing migration spec).
 */
describeWithDatabase('AllowFreeEstimateBomLine (real Postgres)', () => {
  const migration = new AllowFreeEstimateBomLine1796101234567();
  let dataSource: DataSource;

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
  });

  afterAll(async () => {
    await dataSource?.destroy();
  });

  async function inScratchSchema(
    run: (runner: QueryRunner) => Promise<void>,
  ): Promise<void> {
    const runner = dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      const schema = `scratch_free_bom_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
      await runner.query(`CREATE SCHEMA ${schema}`);
      await runner.query(`SET LOCAL search_path TO ${schema}`);
      await runner.query(`CREATE TABLE items (id SERIAL PRIMARY KEY)`);
      await runner.query(`
        CREATE TABLE sales_estimate_bom_lines (
          id SERIAL PRIMARY KEY,
          item_id INT NOT NULL REFERENCES items(id),
          item_code VARCHAR(64) NOT NULL
        )
      `);
      await run(runner);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  }

  const isNullable = async (runner: QueryRunner): Promise<boolean> => {
    const [row] = (await runner.query(
      `SELECT is_nullable FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'sales_estimate_bom_lines' AND column_name = 'item_id'`,
    )) as Array<{ is_nullable: string }>;
    return row.is_nullable === 'YES';
  };

  it('lets item_id be null while item_code stays required, and restores NOT NULL on down', async () => {
    await inScratchSchema(async (runner) => {
      expect(await isNullable(runner)).toBe(false);

      await migration.up(runner);

      expect(await isNullable(runner)).toBe(true);
      await runner.query(
        `INSERT INTO sales_estimate_bom_lines (item_id, item_code) VALUES (NULL, '')`,
      );
      await expect(
        runner.query(
          `INSERT INTO sales_estimate_bom_lines (item_id, item_code) VALUES (NULL, NULL)`,
        ),
      ).rejects.toThrow();
    });

    await inScratchSchema(async (runner) => {
      await migration.up(runner);
      await migration.down(runner);

      expect(await isNullable(runner)).toBe(false);
    });
  });
});
