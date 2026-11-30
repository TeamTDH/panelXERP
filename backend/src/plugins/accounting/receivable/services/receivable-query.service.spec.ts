import {
  describeWithDatabase,
  openReceivableHarness,
  type ReceivableActor,
  type ReceivableHarness,
} from '@plugins/accounting/receivable/receivable-db.helper-spec';

interface ListBody {
  data: Array<{
    orderId: number;
    orderCode: string;
    status: string | null;
    salesOwnerName: string | null;
    scheduled: number;
    unscheduled: number;
    invoiced: number;
    collected: number;
    receivable: number;
    toCollect: number;
    nextDueDate: string | null;
    overdueAmount: number;
  }>;
  meta: { page: number; limit: number; total: number; totalPages: number };
}

interface PageBody {
  order: { id: number; code: string; status: string; total: number };
  plan: { orderCode: string } | null;
  summary: Record<string, number>;
  milestones: Array<{
    id: number;
    invoiced: number;
    collected: number;
    toCollect: number;
    state: string;
    invoices: Array<Record<string, unknown>>;
    collections: Array<Record<string, unknown>>;
  }>;
}

/** Every key at every depth of a JSON value. */
function keysDeep(value: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    for (const item of value) keysDeep(item, found);
  } else if (value !== null && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      found.add(key);
      keysDeep(child, found);
    }
  }
  return found;
}

/** Freezes only `Date`, so the database driver and HTTP timers keep running. */
const freezeClockAt = (iso: string) =>
  jest.useFakeTimers({
    now: new Date(iso),
    doNotFake: [
      'hrtime',
      'nextTick',
      'performance',
      'queueMicrotask',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'requestIdleCallback',
      'cancelIdleCallback',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout',
    ],
  });

describeWithDatabase('Receivable reads (real Postgres)', () => {
  jest.setTimeout(180_000);

  let d: ReceivableHarness;

  beforeAll(async () => {
    d = await openReceivableHarness();
  });

  afterAll(async () => {
    await d?.close();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const page = async (orderId: number, as: ReceivableActor = 'accountant') =>
    (await d.read(`orders/${orderId}`, as).expect(200)).body as PageBody;
  const list = async (
    query: string,
    as: ReceivableActor = 'accountant',
  ): Promise<ListBody> =>
    (await d.read(`receivables?${query}`, as).expect(200)).body as ListBody;
  const codeOf = async (orderId: number): Promise<string> => {
    const [row]: Array<{ code: string }> = await d.dataSource.query(
      `SELECT code FROM sales_orders WHERE id = $1`,
      [orderId],
    );
    return row.code;
  };

  describe('the figures of an order', () => {
    it('adds up the schedule, the invoices and the collections', async () => {
      const project = d.token('figures');
      const { orderId, milestoneIds } = await d.scheduled({
        total: 10_000_000,
        project,
        milestones: [
          {
            amount: 3_000_000,
            dueDate: '2031-06-30',
            invoiced: 3_000_000,
            collected: 1_000_000,
          },
          { amount: 2_000_000, dueDate: '2031-07-30' },
        ],
      });

      const body = await page(orderId);

      expect(body.order).toMatchObject({
        id: orderId,
        status: 'open',
        total: 10_000_000,
      });
      expect(body.plan?.orderCode).toBe(body.order.code);
      expect(body.summary).toEqual({
        scheduled: 5_000_000,
        unscheduled: 5_000_000,
        invoiced: 3_000_000,
        collected: 1_000_000,
        receivable: 2_000_000,
        toCollect: 4_000_000,
      });
      expect(body.milestones.map((m) => m.id)).toEqual(milestoneIds);
      expect(body.milestones.map((m) => m.state)).toEqual([
        'partial',
        'unpaid',
      ]);
      expect(body.milestones[0]).toMatchObject({
        invoiced: 3_000_000,
        collected: 1_000_000,
        toCollect: 2_000_000,
      });
    });

    it('marks a milestone paid once everything is collected', async () => {
      const { orderId } = await d.scheduled({
        total: 1_000_000,
        project: d.token('paid'),
        milestones: [
          {
            amount: 1_000_000,
            dueDate: '2031-06-30',
            invoiced: 1_000_000,
            collected: 1_000_000,
          },
        ],
      });

      const body = await page(orderId);

      expect(body.milestones[0]).toMatchObject({ state: 'paid', toCollect: 0 });
      expect(body.summary).toMatchObject({ receivable: 0, toCollect: 0 });
    });

    it('lists a voided collection and a voided invoice flagged, and counts neither', async () => {
      const { orderId, milestoneIds } = await d.scheduled({
        total: 10_000_000,
        project: d.token('voids'),
        milestones: [
          {
            amount: 3_000_000,
            dueDate: '2031-06-30',
            invoiced: 3_000_000,
            collected: 1_000_000,
          },
          { amount: 2_000_000, dueDate: '2031-07-30' },
        ],
      });
      const extraCollection = await d
        .collect(milestoneIds[0], d.collectionBody(500_000, { note: 'Typo' }))
        .expect(201);
      await d
        .voidCollection((extraCollection.body as { id: number }).id)
        .expect(200);
      const extraInvoice = await d
        .invoice(
          milestoneIds[1],
          d.invoiceBody(500_000, { invoiceNo: d.no('VOIDED') }),
        )
        .expect(201);
      await d
        .voidInvoice((extraInvoice.body as { id: number }).id, {
          reason: 'Wrong buyer',
        })
        .expect(200);

      const body = await page(orderId);

      expect(body.summary).toMatchObject({
        invoiced: 3_000_000,
        collected: 1_000_000,
        receivable: 2_000_000,
        toCollect: 4_000_000,
      });
      const [first, second] = body.milestones;
      expect(first.collections).toHaveLength(2);
      expect(first.collections[1]).toMatchObject({
        amount: 500_000,
        voidReason: 'Wrong amount',
      });
      expect(first.collections[1].voidedAt).not.toBeNull();
      expect(first.collections[0].voidedAt).toBeNull();
      expect(second.invoices).toHaveLength(1);
      expect(second.invoices[0]).toMatchObject({
        amount: 500_000,
        voidReason: 'Wrong buyer',
      });
      expect(second.invoiced).toBe(0);
      expect(second.state).toBe('unpaid');
    });

    it('leaves a soft-deleted milestone out of the schedule', async () => {
      const { orderId, milestoneIds } = await d.scheduled({
        total: 10_000_000,
        project: d.token('deleted'),
        milestones: [
          { amount: 3_000_000, dueDate: '2031-06-30' },
          { amount: 2_000_000, dueDate: '2031-07-30' },
        ],
      });
      await d.del(milestoneIds[1]).expect(204);

      const body = await page(orderId);

      expect(body.milestones.map((m) => m.id)).toEqual([milestoneIds[0]]);
      expect(body.summary).toMatchObject({
        scheduled: 3_000_000,
        unscheduled: 7_000_000,
      });
    });

    it('answers a page with no plan and no milestone for an order not yet scheduled', async () => {
      const orderId = await d.unscheduled({
        total: 4_000_000,
        project: d.token('bare'),
      });

      const body = await page(orderId);

      expect(body.plan).toBeNull();
      expect(body.milestones).toEqual([]);
      expect(body.summary).toEqual({
        scheduled: 0,
        unscheduled: 4_000_000,
        invoiced: 0,
        collected: 0,
        receivable: 0,
        toCollect: 0,
      });
    });

    it('answers the same 404 for a missing order and one out of scope', async () => {
      const { orderId } = await d.scheduled({
        total: 1_000_000,
        project: d.token('hidden'),
        owner: 'sales_a',
        milestones: [{ amount: 1000, dueDate: '2031-06-30' }],
      });
      const missing = await d.read('orders/2147483000').expect(404);

      const hidden = await d.read(`orders/${orderId}`, 'salesB').expect(404);

      expect(hidden.body).toEqual(missing.body);
    });
  });

  describe('the debt list filters', () => {
    it('keeps the due-state edges on the Vietnam day at 18:00Z: yesterday, today, +3, +4', async () => {
      const project = d.token('edges');
      const dates = [
        ['yesterday', '2031-01-01'],
        ['today', '2031-01-02'],
        ['plus3', '2031-01-05'],
        ['plus4', '2031-01-06'],
      ];
      const orders: Record<string, number> = {};
      for (const [name, dueDate] of dates) {
        const { orderId } = await d.scheduled({
          total: 1_000_000,
          project: `${project} ${name}`,
          milestones: [{ amount: 100_000, dueDate }],
        });
        orders[name] = orderId;
      }
      freezeClockAt('2031-01-01T18:00:00Z');
      const idsOf = (body: ListBody) => body.data.map((row) => row.orderId);

      const overdue = await list(`search=${project}&dueState=overdue`);
      const upcoming = await list(`search=${project}&dueState=upcoming`);
      const any = await list(`search=${project}`);

      expect(idsOf(overdue)).toEqual([orders.yesterday]);
      expect(overdue.data[0].overdueAmount).toBe(100_000);
      expect(idsOf(upcoming)).toEqual([orders.today, orders.plus3]);
      expect(idsOf(any)).toEqual([
        orders.yesterday,
        orders.today,
        orders.plus3,
        orders.plus4,
      ]);
    });

    it('treats a milestone with nothing left to collect as neither overdue nor upcoming', async () => {
      const project = d.token('settled-due');
      await d.scheduled({
        total: 1_000_000,
        project,
        milestones: [
          {
            amount: 100_000,
            dueDate: '2020-01-01',
            invoiced: 100_000,
            collected: 100_000,
          },
        ],
      });

      expect((await list(`search=${project}&dueState=overdue`)).data).toEqual(
        [],
      );
      expect((await list(`search=${project}&balance=any`)).data).toHaveLength(
        1,
      );
    });

    it('splits open from settled on what is left to collect', async () => {
      const project = d.token('balance');
      const open = await d.scheduled({
        total: 1_000_000,
        project: `${project} open`,
        milestones: [
          {
            amount: 100_000,
            dueDate: '2031-06-30',
            invoiced: 100_000,
            collected: 40_000,
          },
        ],
      });
      const settled = await d.scheduled({
        total: 1_000_000,
        project: `${project} settled`,
        milestones: [
          {
            amount: 100_000,
            dueDate: '2031-06-30',
            invoiced: 100_000,
            collected: 100_000,
          },
        ],
      });

      const ids = async (query: string) =>
        (await list(`search=${project}&${query}`)).data.map(
          (row) => row.orderId,
        );

      expect(await ids('')).toEqual([open.orderId]);
      expect(await ids('balance=open')).toEqual([open.orderId]);
      expect(await ids('balance=settled')).toEqual([settled.orderId]);
      expect(await ids('balance=any')).toEqual([open.orderId, settled.orderId]);
    });

    it('finds an order by code, customer or project without caring for accents or case', async () => {
      const project = d.token('Search');
      const { orderId } = await d.scheduled({
        total: 1_000_000,
        project: `Cầu Giấy ${project}`,
        milestones: [{ amount: 1000, dueDate: '2031-06-30' }],
      });
      const [row]: Array<{ code: string; customer_name: string }> =
        await d.dataSource.query(
          `SELECT code, customer_name FROM sales_orders WHERE id = $1`,
          [orderId],
        );

      for (const search of [
        `cau giay ${project.toLowerCase()}`,
        `CẦU GIẤY ${project}`,
        row.code.toLowerCase(),
        row.customer_name.toUpperCase(),
      ]) {
        const body = await list(`search=${encodeURIComponent(search)}`);
        expect(body.data.map((r) => r.orderId)).toContain(orderId);
      }
      expect(
        (await list(`search=${encodeURIComponent(`Không có đâu ${project}`)}`))
          .data,
      ).toEqual([]);
    });

    it('lists overdue first, then the earliest next due date, then the plan order', async () => {
      const project = d.token('order');
      const later = await d.scheduled({
        total: 1_000_000,
        project: `${project} later`,
        milestones: [{ amount: 1000, dueDate: '2031-09-01' }],
      });
      const tieFirst = await d.scheduled({
        total: 1_000_000,
        project: `${project} tie a`,
        milestones: [{ amount: 1000, dueDate: '2031-08-01' }],
      });
      const tieSecond = await d.scheduled({
        total: 1_000_000,
        project: `${project} tie b`,
        milestones: [{ amount: 1000, dueDate: '2031-08-01' }],
      });
      const overdue = await d.scheduled({
        total: 1_000_000,
        project: `${project} overdue`,
        milestones: [{ amount: 1000, dueDate: '2020-01-01' }],
      });

      const body = await list(`search=${project}`);

      expect(body.data.map((row) => row.orderId)).toEqual([
        overdue.orderId,
        tieFirst.orderId,
        tieSecond.orderId,
        later.orderId,
      ]);
      expect(body.data[0].nextDueDate).toBe('2020-01-01');
    });

    it('pages the rows and reports the total of the whole result', async () => {
      const project = d.token('paging');
      for (let n = 1; n <= 3; n++) {
        await d.scheduled({
          total: 1_000_000,
          project,
          milestones: [{ amount: 1000, dueDate: `2031-0${n}-15` }],
        });
      }

      const second = await list(`search=${project}&page=2&limit=2`);
      const first = await list(`search=${project}&page=1&limit=2`);

      expect(first.data).toHaveLength(2);
      expect(second.data).toHaveLength(1);
      expect(second.meta).toEqual({
        page: 2,
        limit: 2,
        total: 3,
        totalPages: 2,
      });
      expect(first.meta.total).toBe(3);
      expect(
        [...first.data, ...second.data].map((row) => row.nextDueDate),
      ).toEqual(['2031-01-15', '2031-02-15', '2031-03-15']);
    });

    it('still lists a cancelled order, with its live status', async () => {
      const project = d.token('cancelled');
      const { orderId } = await d.scheduled({
        total: 1_000_000,
        project,
        milestones: [{ amount: 1000, dueDate: '2031-06-30' }],
      });
      await d.setOrderStatus(orderId, 'cancelled');

      const body = await list(`search=${project}`);

      expect(body.data).toHaveLength(1);
      expect(body.data[0]).toMatchObject({ orderId, status: 'cancelled' });
    });

    it('counts only the live milestones in the scheduled figure of a row', async () => {
      const project = d.token('live-only');
      const { orderId, milestoneIds } = await d.scheduled({
        total: 10_000_000,
        project,
        milestones: [
          { amount: 3_000_000, dueDate: '2031-06-30' },
          { amount: 2_000_000, dueDate: '2031-07-30' },
        ],
      });
      await d.del(milestoneIds[1]).expect(204);

      const [row] = (await list(`search=${project}`)).data;

      expect(row).toMatchObject({
        orderId,
        scheduled: 3_000_000,
        unscheduled: 7_000_000,
        toCollect: 3_000_000,
        nextDueDate: '2031-06-30',
      });
    });

    it('matches % and _ in a search literally instead of as wildcards', async () => {
      const project = d.token('wild');
      const literal = await d.scheduled({
        total: 1_000_000,
        project: `${project} 50%_off`,
        milestones: [{ amount: 1000, dueDate: '2031-06-30' }],
      });
      const lookalike = await d.scheduled({
        total: 1_000_000,
        project: `${project} 50xyoff`,
        milestones: [{ amount: 1000, dueDate: '2031-06-30' }],
      });
      const idsOf = async (search: string) =>
        (await list(`search=${encodeURIComponent(search)}`)).data.map(
          (row) => row.orderId,
        );

      expect(await idsOf(`${project} 50%_off`)).toEqual([literal.orderId]);
      // Scoped by the run's own token so other rows in a shared database cannot change the result.
      expect(await idsOf(`${project} 50%`)).toEqual([literal.orderId]);
      // A percent sign right after the token matches nothing; read as a wildcard it would match both.
      expect(await idsOf(`${project} %`)).toEqual([]);
      expect(await idsOf(`${project} 50`)).toEqual([
        literal.orderId,
        lookalike.orderId,
      ]);
      // An underscore matches an underscore only: this lookalike has none after "50".
      expect(await idsOf(`${project} 50_off`)).toEqual([]);
    });

    it.each(['yes', 'no'])(
      'reports the real total for a page past the last (planned=%s)',
      async (planned) => {
        const project = d.token(`past-${planned}`);
        for (let n = 0; n < 3; n++) {
          if (planned === 'yes') {
            await d.scheduled({
              total: 1_000_000,
              project,
              milestones: [{ amount: 1000, dueDate: '2031-06-30' }],
            });
          } else {
            await d.unscheduled({ project });
          }
        }

        const beyond = await list(
          `search=${project}&planned=${planned}&page=9&limit=2`,
        );

        expect(beyond.data).toEqual([]);
        expect(beyond.meta).toEqual({
          page: 9,
          limit: 2,
          total: 3,
          totalPages: 2,
        });
      },
    );

    it('carries the figures and the current owner name on each row', async () => {
      const project = d.token('row');
      const { orderId } = await d.scheduled({
        total: 10_000_000,
        project,
        owner: 'sales_a',
        milestones: [
          {
            amount: 3_000_000,
            dueDate: '2020-01-01',
            invoiced: 3_000_000,
            collected: 1_000_000,
          },
          { amount: 2_000_000, dueDate: '2031-07-30' },
        ],
      });

      const [row] = (await list(`search=${project}`)).data;

      expect(row).toMatchObject({
        orderId,
        status: 'open',
        scheduled: 5_000_000,
        unscheduled: 5_000_000,
        invoiced: 3_000_000,
        collected: 1_000_000,
        receivable: 2_000_000,
        toCollect: 4_000_000,
        nextDueDate: '2020-01-01',
        overdueAmount: 2_000_000,
      });
      expect(row.salesOwnerName).toEqual(expect.any(String));
    });
  });

  describe('orders still to be scheduled', () => {
    it('lists open, in-production, delivered and completed orders without a live milestone, never a cancelled one', async () => {
      const project = d.token('unplanned');
      const wanted: number[] = [];
      for (const status of [
        'open',
        'in_production',
        'delivered',
        'completed',
      ]) {
        wanted.push(await d.unscheduled({ project, status }));
      }
      await d.unscheduled({ project, status: 'cancelled' });
      await d.scheduled({
        total: 1_000_000,
        project,
        milestones: [{ amount: 1000, dueDate: '2031-06-30' }],
      });

      const body = await list(`search=${project}&planned=no`);

      expect(body.data.map((row) => row.orderId).sort()).toEqual(
        [...wanted].sort(),
      );
      expect(body.data.map((row) => row.status).sort()).toEqual([
        'completed',
        'delivered',
        'in_production',
        'open',
      ]);
      expect(body.data[0]).toMatchObject({
        scheduled: 0,
        invoiced: 0,
        collected: 0,
        receivable: 0,
        toCollect: 0,
        nextDueDate: null,
        overdueAmount: 0,
      });
      expect(body.meta.total).toBe(4);
    });

    it('moves an order whose only milestone was deleted from the scheduled list to the unscheduled one', async () => {
      const project = d.token('emptied');
      const { orderId, milestoneIds } = await d.scheduled({
        total: 1_000_000,
        project,
        milestones: [{ amount: 1000, dueDate: '2031-06-30' }],
      });
      expect(
        (await list(`search=${project}&balance=any`)).data.map(
          (row) => row.orderId,
        ),
      ).toEqual([orderId]);
      await d.del(milestoneIds[0]).expect(204);

      const scheduled = await list(`search=${project}&balance=any`);
      const unscheduled = await list(`search=${project}&planned=no`);

      expect(scheduled.data).toEqual([]);
      expect(unscheduled.data.map((row) => row.orderId)).toEqual([orderId]);
    });

    it('lists a plan whose order cannot be read back with a null status instead of failing', async () => {
      const project = d.token('orphan');
      const { orderId } = await d.scheduled({
        total: 1_000_000,
        project,
        milestones: [{ amount: 1000, dueDate: '2031-06-30' }],
      });
      await d.hideRequest(orderId);

      const body = await list(`search=${project}`);

      expect(body.data).toHaveLength(1);
      expect(body.data[0]).toMatchObject({
        orderId,
        status: null,
        salesOwnerName: null,
        scheduled: 1000,
      });
    });
  });

  describe('who reads which orders', () => {
    it('shows sales_a only the orders sales_a owns now, in the list and on the page', async () => {
      const project = d.token('scope');
      const mine = await d.scheduled({
        total: 1_000_000,
        project: `${project} mine`,
        owner: 'sales_a',
        milestones: [{ amount: 1000, dueDate: '2031-06-30' }],
      });
      const theirs = await d.scheduled({
        total: 1_000_000,
        project: `${project} theirs`,
        owner: 'sales_b',
        milestones: [{ amount: 1000, dueDate: '2031-06-30' }],
      });
      const theirsCode = await codeOf(theirs.orderId);

      const asA = await list(`search=${project}`, 'salesA');
      const asB = await list(`search=${project}`, 'salesB');

      expect(asA.data.map((row) => row.orderId)).toEqual([mine.orderId]);
      expect(asB.data.map((row) => row.orderId)).toEqual([theirs.orderId]);
      expect(JSON.stringify(asA.data)).not.toContain(theirsCode);
      await page(mine.orderId, 'salesA');
      await d.read(`orders/${theirs.orderId}`, 'salesA').expect(404);
      await d.read(`orders/${mine.orderId}`, 'salesB').expect(404);
    });

    it('follows the current owner, not a copy: after a reassignment the old owner is shut out', async () => {
      const project = d.token('reassign');
      const { orderId } = await d.scheduled({
        total: 1_000_000,
        project,
        owner: 'sales_a',
        milestones: [{ amount: 1000, dueDate: '2031-06-30' }],
      });
      const unplanned = await d.unscheduled({ project, owner: 'sales_a' });
      expect(
        (await list(`search=${project}`, 'salesA')).data.map(
          (row) => row.orderId,
        ),
      ).toEqual([orderId]);

      await d.reassign(orderId, 'sales_b');
      await d.reassign(unplanned, 'sales_b');

      expect((await list(`search=${project}`, 'salesA')).data).toEqual([]);
      expect(
        (await list(`search=${project}&planned=no`, 'salesA')).data,
      ).toEqual([]);
      await d.read(`orders/${orderId}`, 'salesA').expect(404);
      const asB = await list(`search=${project}`, 'salesB');
      expect(asB.data.map((row) => row.orderId)).toEqual([orderId]);
      expect(asB.data[0].salesOwnerName).toEqual(expect.any(String));
      expect(
        (await list(`search=${project}&planned=no`, 'salesB')).data.map(
          (row) => row.orderId,
        ),
      ).toEqual([unplanned]);
      await page(orderId, 'salesB');
    });

    it.each<ReceivableActor>(['accountant', 'director', 'admin', 'salesMgr'])(
      'shows %s every owner’s orders',
      async (actor) => {
        const project = d.token('everyone');
        const a = await d.scheduled({
          total: 1_000_000,
          project: `${project} a`,
          owner: 'sales_a',
          milestones: [{ amount: 1000, dueDate: '2031-06-30' }],
        });
        const b = await d.scheduled({
          total: 1_000_000,
          project: `${project} b`,
          owner: 'sales_b',
          milestones: [{ amount: 1000, dueDate: '2031-06-30' }],
        });

        const body = await list(`search=${project}`, actor);

        expect(body.data.map((row) => row.orderId).sort()).toEqual(
          [a.orderId, b.orderId].sort(),
        );
        await page(a.orderId, actor);
        await page(b.orderId, actor);
      },
    );
  });

  describe('what a caller without receivable:manage may read', () => {
    /** One kept collection with a note, one voided collection with a note, one voided invoice. */
    const setup = async () => {
      const { orderId, milestoneIds, invoiceIds } = await d.scheduled({
        total: 1_000_000,
        project: d.token('shaping'),
        owner: 'sales_a',
        milestones: [
          { amount: 500_000, dueDate: '2031-06-30', invoiced: 500_000 },
          { amount: 300_000, dueDate: '2031-07-30', invoiced: 300_000 },
        ],
      });
      await d
        .collect(milestoneIds[0], d.collectionBody(1000, { note: 'Deposit' }))
        .expect(201);
      const typo = await d
        .collect(milestoneIds[0], d.collectionBody(2000, { note: 'Typo' }))
        .expect(201);
      await d
        .voidCollection((typo.body as { id: number }).id, {
          reason: 'Entered twice',
        })
        .expect(200);
      await d.voidInvoice(invoiceIds[1], { reason: 'Duplicate' }).expect(200);
      return orderId;
    };

    it.each<ReceivableActor>(['salesA', 'salesMgr'])(
      'leaves every note and void reason out for %s: the keys are absent at every depth',
      async (actor) => {
        const orderId = await setup();

        const body = (await d.read(`orders/${orderId}`, actor).expect(200))
          .body as unknown;

        const keys = keysDeep(body);
        expect(keys.has('note')).toBe(false);
        expect(keys.has('voidReason')).toBe(false);
        expect(keys.has('voidedAt')).toBe(true);
        expect(JSON.stringify(body)).not.toMatch(
          /Deposit|Typo|Entered twice|Duplicate/,
        );
      },
    );

    it.each<ReceivableActor>(['accountant', 'director', 'admin'])(
      'gives %s the notes and the void reasons',
      async (actor) => {
        const orderId = await setup();

        const body = (await d.read(`orders/${orderId}`, actor).expect(200))
          .body as PageBody;

        const [first, second] = body.milestones;
        expect(first.collections.map((c) => c.note)).toEqual([
          'Deposit',
          'Typo',
        ]);
        expect(first.collections[1].voidReason).toBe('Entered twice');
        expect(second.invoices[0].voidReason).toBe('Duplicate');
        const keys = keysDeep(body);
        expect(keys.has('note')).toBe(true);
        expect(keys.has('voidReason')).toBe(true);
      },
    );
  });
});
