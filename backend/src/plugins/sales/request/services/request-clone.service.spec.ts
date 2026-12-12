import { randomBytes } from 'crypto';

import { NotFoundException } from '@nestjs/common';

import { DataScopeService } from '@shared/services/data-scope.service';

import { Item } from '@plugins/catalog/item/entities/item.entity';
import { CrmGateway } from '@plugins/crm/_shared/gateways/crm-gateway';
import { Contact } from '@plugins/crm/contact/entities/contact.entity';
import { Customer } from '@plugins/crm/customer/entities/customer.entity';
import { Project } from '@plugins/crm/project/entities/project.entity';
import { yearlyDocumentCode } from '@plugins/sales/_shared/utils/sales-document-code.util';
import { EstimateRevision } from '@plugins/sales/estimate/entities/estimate-revision.entity';
import { Estimate } from '@plugins/sales/estimate/entities/estimate.entity';
import {
  describeWithDatabase,
  openQuotationDb,
  type PanelSpec,
  type QuotationDb,
} from '@plugins/sales/quotation/quotation-db.helper-spec';
import { RequestCloneService } from '@plugins/sales/request/services/request-clone.service';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Cloning a request to another customer against the real Postgres of the compose stack: what is
 * copied, the price taken from the catalog, the data scope, and that a failure halfway leaves
 * nothing behind.
 */
describeWithDatabase('RequestCloneService against Postgres', () => {
  let db: QuotationDb;
  let service: RequestCloneService;
  let targetOfA: number;
  let targetOfB: number;

  const PANELS: PanelSpec[] = [
    { tag: 'MSB-01', quantity: 2, unitCost: 1234 },
    { tag: 'DB-02', quantity: 1, unitCost: 500, freeLine: true },
  ];

  beforeAll(async () => {
    db = await openQuotationDb([Customer, Project, Contact, Item]);
    service = new RequestCloneService(
      db.dataSource,
      new DataScopeService(),
      new CrmGateway(
        db.dataSource.getRepository(Customer),
        db.dataSource.getRepository(Project),
        db.dataSource.getRepository(Contact),
      ),
      db.requests,
    );
    const customer = async (owner: number) => {
      const [row]: Array<{ id: number }> = await db.dataSource.query(
        `INSERT INTO customers (code, name, sales_owner_id) VALUES ($1, 'CLONE target', $2) RETURNING id`,
        [`KH_CL${randomBytes(4).toString('hex')}`, owner],
      );
      return row.id;
    };
    targetOfA = await customer(db.salesA.userId);
    targetOfB = await customer(db.salesB.userId);
  });

  afterEach(async () => {
    const targets = [targetOfA, targetOfB];
    const requests = `SELECT id FROM sales_requests WHERE customer_id = ANY($1)`;
    await db.dataSource.query(
      `DELETE FROM sales_estimates WHERE request_id IN (${requests})`,
      [targets],
    );
    await db.dataSource.query(
      `DELETE FROM sales_request_activities WHERE request_id IN (${requests})`,
      [targets],
    );
    await db.dataSource.query(
      `DELETE FROM sales_requests WHERE customer_id = ANY($1)`,
      [targets],
    );
    await db.dataSource.query(
      `UPDATE items SET reference_price = 1000, unit = 'Cái', is_deleted = false WHERE id = $1`,
      [db.itemId],
    );
    await db.cleanup();
  });

  afterAll(async () => {
    if (!db) return;
    await db.dataSource.query(`DELETE FROM customers WHERE id = ANY($1)`, [
      [targetOfA, targetOfB],
    ]);
    await db.close();
  });

  const source = async () => {
    const made = await db.estimatedRequest(PANELS);
    await db.dataSource.query(
      `UPDATE sales_requests SET technical_requirements = 'IP54, form 2b',
         quotation_due_date = '2027-01-20' WHERE id = $1`,
      [made.requestId],
    );
    return made;
  };

  const clone = (
    requestId: number,
    customerId = targetOfA,
    actor = db.salesA,
  ) => service.clone(requestId, { customerId, title: 'Clone title' }, actor);

  const requestCount = async () =>
    Number(
      (
        await db.dataSource.query<Array<{ count: string }>>(
          `SELECT COUNT(*) FROM sales_requests WHERE customer_id = ANY($1)`,
          [[targetOfA, targetOfB]],
        )
      )[0].count,
    );

  /** Every stored row of an estimate, so "the source did not change" compares bytes. */
  const storedTree = async (requestId: number) => {
    const rows = <T = Record<string, unknown>>(sql: string) =>
      db.dataSource.query<T[]>(sql, [requestId]);
    const revisions = `SELECT r.id FROM sales_estimate_revisions r
      JOIN sales_estimates e ON e.id = r.estimate_id WHERE e.request_id = $1`;
    const panels = `SELECT id FROM sales_estimate_panels WHERE revision_id IN (${revisions})`;
    return {
      request: await rows(`SELECT * FROM sales_requests WHERE id = $1`),
      estimates: await rows(
        `SELECT * FROM sales_estimates WHERE request_id = $1`,
      ),
      revisions: await rows(
        `SELECT * FROM sales_estimate_revisions WHERE id IN (${revisions}) ORDER BY id`,
      ),
      panels: await rows(
        `SELECT * FROM sales_estimate_panels WHERE revision_id IN (${revisions}) ORDER BY id`,
      ),
      bomLines: await rows(
        `SELECT * FROM sales_estimate_bom_lines WHERE panel_id IN (${panels}) ORDER BY id`,
      ),
      costLines: await rows(
        `SELECT * FROM sales_estimate_cost_lines WHERE panel_id IN (${panels}) ORDER BY id`,
      ),
    };
  };

  it('copies requirements, panels, lines and costs into a new draft priced from the catalog', async () => {
    const made = await source();
    const before = await storedTree(made.requestId);
    const [firstPanel] = before.panels;
    await db.dataSource.query(
      `UPDATE sales_estimate_panels SET is_ai_generated = true WHERE id = $1`,
      [firstPanel.id],
    );
    await db.dataSource.query(
      `UPDATE sales_estimate_bom_lines SET is_ai_generated = true, ai_confidence = 0.8,
         ai_note = 'matched', is_verified = true, cell_colors = '{"quantity":"red"}',
         reviewed_by = $2, reviewed_by_name = 'X', reviewed_at = now() WHERE panel_id = $1`,
      [firstPanel.id, db.engineer.userId],
    );
    await db.dataSource.query(
      `INSERT INTO sales_estimate_cost_lines (panel_id, category, description, amount)
       VALUES ($1, 'labor', 'Lắp ráp', 300)`,
      [firstPanel.id],
    );
    const untouched = await storedTree(made.requestId);

    const made2 = await clone(made.requestId);

    expect(made2).toMatchObject({
      status: 'draft',
      title: 'Clone title',
      customerId: targetOfA,
      salesOwnerId: db.salesA.userId,
      assignedEngineerId: null,
      technicalRequirements: 'IP54, form 2b',
      quotationDueDate: null,
    });
    const copy = await storedTree(made2.id);
    expect(copy.estimates).toEqual([
      expect.objectContaining({ status: 'draft', latest_revision: 1 }),
    ]);
    expect(copy.estimates[0].code).not.toBe(untouched.estimates[0].code);
    // (1000 catalog + 300 labor) × 2; the free-hand line has no catalog price.
    expect(Number(copy.estimates[0].total)).toBe(2600);
    expect(
      copy.panels.map((panel) => ({
        tag: panel.tag,
        quantity: panel.quantity,
        ai: panel.is_ai_generated,
        total: Number(panel.total),
      })),
    ).toEqual([
      { tag: 'MSB-01', quantity: 2, ai: false, total: 2600 },
      { tag: 'DB-02', quantity: 1, ai: false, total: 0 },
    ]);
    expect(copy.bomLines.map((line) => Number(line.unit_cost))).toEqual([
      1000, 0,
    ]);
    expect(copy.bomLines[0]).toMatchObject({
      is_ai_generated: true,
      ai_note: 'matched',
      is_verified: true,
      cell_colors: {},
      reviewed_by: null,
      reviewed_by_name: null,
      reviewed_at: null,
    });
    expect(copy.costLines.map((line) => line.description)).toEqual(['Lắp ráp']);

    expect(await storedTree(made.requestId)).toEqual(untouched);
    const notes = await db.dataSource.query<Array<{ note: string }>>(
      `SELECT note FROM sales_request_activities WHERE request_id = $1 AND action = 'created'`,
      [made2.id],
    );
    expect(notes).toEqual([{ note: untouched.request[0].code }]);
  });

  it.each([
    [
      'its unit changed',
      `UPDATE items SET unit = 'Cuộn', reference_price = 9000 WHERE id = $1`,
    ],
    ['it was deleted', `UPDATE items SET is_deleted = true WHERE id = $1`],
  ])(
    'leaves a line at 0 when the catalog row is unusable because %s',
    async (_, sql) => {
      const made = await source();
      await db.dataSource.query(sql, [db.itemId]);

      const made2 = await clone(made.requestId);

      const copy = await storedTree(made2.id);
      expect(copy.bomLines.map((line) => Number(line.unit_cost))).toEqual([
        0, 0,
      ]);
      expect(copy.bomLines[0].item_unit).toBe('Cái');
    },
  );

  it('clones a request with no estimate and names its source when it has no requirements', async () => {
    const requestId = await db.requestAt('draft');
    const [{ code }]: Array<{ code: string }> = await db.dataSource.query(
      `SELECT code FROM sales_requests WHERE id = $1`,
      [requestId],
    );

    const made = await clone(requestId);

    expect(made.technicalRequirements).toBe(`Nhân bản từ ${code}`);
    expect((await storedTree(made.id)).estimates).toEqual([]);
  });

  it('answers 404 outside the data scope, on either side, and writes nothing', async () => {
    const made = await source();

    await expect(
      clone(made.requestId, targetOfB, db.salesB),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(clone(made.requestId, targetOfB)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(clone(made.requestId, -1)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(clone(-1)).rejects.toBeInstanceOf(NotFoundException);
    expect(await requestCount()).toBe(0);
  });

  it('leaves no request behind when copying the tree fails halfway', async () => {
    const made = await source();
    await db.dataSource.query(
      `UPDATE items SET reference_price = 900000000000000 WHERE id = $1`,
      [db.itemId],
    );

    await expect(clone(made.requestId)).rejects.toThrow(/exceeds/);

    expect(await requestCount()).toBe(0);
  });

  it('retries when another estimate takes the code first', async () => {
    const made = await source();
    const other = await db.requestAt('assigned');
    const runner = db.dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    const taken = await yearlyDocumentCode({
      manager: runner.manager,
      table: 'sales_estimates',
      prefix: 'DT',
      now: new Date(),
    });
    await runner.manager
      .getRepository(Estimate)
      .insert({ code: taken, requestId: other });

    const outcome = clone(made.requestId);
    await sleep(600);
    await runner.commitTransaction();
    await runner.release();

    const copy = await storedTree((await outcome).id);
    expect(copy.estimates[0].code).not.toBe(taken);
  });

  it('copies an estimate created while it waits for the source request', async () => {
    const requestId = await db.requestAt('assigned');
    const runner = db.dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    // As creating an estimate does: the request is locked, then the estimate is written.
    await runner.query(
      `SELECT id FROM sales_requests WHERE id = $1 FOR UPDATE`,
      [requestId],
    );
    const code = await yearlyDocumentCode({
      manager: runner.manager,
      table: 'sales_estimates',
      prefix: 'DT',
      now: new Date(),
    });
    const { identifiers } = await runner.manager
      .getRepository(Estimate)
      .insert({ code, requestId });
    await runner.manager
      .getRepository(EstimateRevision)
      .insert({ estimateId: identifiers[0].id as number, revision: 1 });

    const outcome = clone(requestId);
    await sleep(600);
    await runner.commitTransaction();
    await runner.release();

    const copy = await storedTree((await outcome).id);
    expect(copy.estimates).toHaveLength(1);
  });
});
