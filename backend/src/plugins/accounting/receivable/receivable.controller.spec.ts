import { RECEIVABLE_MANAGE } from '@plugins/accounting/receivable/permissions/receivable.permissions';
import {
  describeWithDatabase,
  openReceivableHarness,
  type ReceivableActor,
  type ReceivableHarness,
} from '@plugins/accounting/receivable/receivable-db.helper-spec';

const body = { name: 'Đợt 1', amount: 1000, dueDate: '2031-06-30' };

/**
 * The milestone routes over HTTP against the real Postgres of the compose stack: who may write
 * (`receivable:manage` only), and that an order outside the caller's scope answers 404 before
 * any 409.
 */
describeWithDatabase('Receivable routes (real Postgres)', () => {
  jest.setTimeout(120_000);

  let d: ReceivableHarness;

  beforeAll(async () => {
    d = await openReceivableHarness();
  });

  afterAll(async () => {
    await d?.close();
  });

  const refused: ReceivableActor[] = [
    'salesA',
    'salesMgr',
    'engineer',
    'engineeringLead',
    'purchasing',
    'storekeeper',
    'productionManager',
    'technician',
    'qcInspector',
  ];
  const allowed: ReceivableActor[] = ['accountant', 'director', 'admin'];

  describe.each(refused)('%s', (actor) => {
    it('is refused on all three routes (403) and nothing is written', async () => {
      const orderId = await d.newOrder();
      const { id } = await d.milestone(orderId, body);

      await d.post(orderId, body, actor).expect(403);
      await d.patch(id, { name: 'x' }, actor).expect(403);
      await d.del(id, actor).expect(403);

      expect(await d.rows(orderId)).toHaveLength(1);
      expect(await d.rows(orderId)).toMatchObject([
        { name: 'Đợt 1', is_deleted: false },
      ]);
    });
  });

  describe.each(refused)('%s on the invoice and collection routes', (actor) => {
    it('is refused on all four (403) and nothing is written or voided', async () => {
      const { milestoneId, invoiceId } = await d.funded({
        amount: 1_000_000,
        invoiced: 1_000_000,
      });
      const collected = await d
        .collect(milestoneId, d.collectionBody(1000))
        .expect(201);
      const collectionId = (collected.body as { id: number }).id;

      await d.invoice(milestoneId, d.invoiceBody(1000), actor).expect(403);
      await d.voidInvoice(invoiceId as number, undefined, actor).expect(403);
      await d.collect(milestoneId, d.collectionBody(1000), actor).expect(403);
      await d.voidCollection(collectionId, undefined, actor).expect(403);

      const children = await d.children(milestoneId);
      expect(children.invoices).toMatchObject([{ voided_at: null }]);
      expect(children.collections).toMatchObject([{ voided_at: null }]);
    });
  });

  describe.each(allowed)('%s on the invoice and collection routes', (actor) => {
    it('records and voids an invoice and a collection', async () => {
      const { milestoneId } = await d.funded({ amount: 1_000_000 });

      const invoice = await d
        .invoice(milestoneId, d.invoiceBody(1_000_000), actor)
        .expect(201);
      const collection = await d
        .collect(milestoneId, d.collectionBody(1000), actor)
        .expect(201);
      await d
        .voidCollection(
          (collection.body as { id: number }).id,
          undefined,
          actor,
        )
        .expect(200);
      await d
        .voidInvoice((invoice.body as { id: number }).id, undefined, actor)
        .expect(200);
    });
  });

  describe.each(allowed)('%s', (actor) => {
    it('creates, edits and deletes a milestone', async () => {
      const orderId = await d.newOrder();

      const created = await d.post(orderId, body, actor).expect(201);
      const id = (created.body as { id: number }).id;
      await d.patch(id, { name: 'Đổi tên' }, actor).expect(200);
      await d.del(id, actor).expect(204);
    });
  });

  describe('another sales owner’s order', () => {
    it('is refused for permission first: sales_b gets 403 without receivable:manage', async () => {
      const orderId = await d.newOrder({ owner: 'sales_a' });
      const { id } = await d.milestone(orderId, body);

      await d.post(orderId, body, 'salesB').expect(403);
      await d.patch(id, { name: 'x' }, 'salesB').expect(403);
    });

    it('answers 404, before any 409, once sales_b holds receivable:manage', async () => {
      const cancelled = await d.newOrder({
        owner: 'sales_a',
        status: 'cancelled',
      });
      const open = await d.newOrder({ owner: 'sales_a' });
      const { id } = await d.milestone(open, body);
      await d.setOrderStatus(open, 'cancelled');

      await d.withGrant('salesB', RECEIVABLE_MANAGE, async () => {
        // The cancelled order would answer 409 to its owner's accountant; to sales_b it is not there.
        await d.post(cancelled, body, 'salesB').expect(404);
        await d.patch(id, { name: 'x' }, 'salesB').expect(404);
        await d.del(id, 'salesB').expect(404);
      });
      await d.post(cancelled, body).expect(409);
      await d.patch(id, { name: 'x' }).expect(409);
    });

    it('lets the owner through the scope once granted receivable:manage', async () => {
      const orderId = await d.newOrder({ owner: 'sales_a' });

      await d.withGrant('salesA', RECEIVABLE_MANAGE, async () => {
        await d.post(orderId, body, 'salesA').expect(201);
      });
    });
  });
  describe.each(
    refused.filter((actor) => actor !== 'salesA' && actor !== 'salesMgr'),
  )('%s on the read routes', (actor) => {
    it('is refused on both (403)', async () => {
      const orderId = await d.newOrder();

      await d.read(`orders/${orderId}`, actor).expect(403);
      await d.read('receivables', actor).expect(403);
    });
  });

  describe.each<ReceivableActor>(['salesA', 'salesMgr', ...allowed])(
    '%s on the read routes',
    (actor) => {
      it('may read the list and an order page it reaches', async () => {
        const { orderId } = await d.scheduled({
          total: 1_000_000,
          project: d.token('read'),
          owner: 'sales_a',
          milestones: [{ amount: 1000, dueDate: '2031-06-30' }],
        });

        await d.read(`orders/${orderId}`, actor).expect(200);
        await d.read('receivables', actor).expect(200);
      });
    },
  );

  describe('a bad list filter', () => {
    it.each([
      ['an unknown due state', 'dueState=soon'],
      ['an empty due state', 'dueState='],
      ['two due states', 'dueState=overdue&dueState=upcoming'],
      ['an unknown balance', 'balance=half'],
      ['an empty balance', 'balance='],
      ['an unknown planned value', 'planned=maybe'],
      ['an empty planned value', 'planned='],
      ['page 0', 'page=0'],
      ['a negative page', 'page=-1'],
      ['a fractional page', 'page=1.5'],
      ['a page that is not a number', 'page=abc'],
      ['an empty page', 'page='],
      ['limit 0', 'limit=0'],
      ['limit 101', 'limit=101'],
      ['a limit that is not a number', 'limit=ten'],
      ['a huge page', 'page=1000000000000000000'],
      ['a page just over the bound', 'page=1000001'],
      ['two searches', 'search=a&search=b'],
    ])('answers 400 for %s', async (_label, query) => {
      await d.read(`receivables?${query}`).expect(400);
    });

    it('treats an empty or blank search as no search and returns the list', async () => {
      await d.scheduled({
        total: 1_000_000,
        project: d.token('blank'),
        milestones: [{ amount: 1000, dueDate: '2031-06-30' }],
      });

      const plain = await d.read('receivables').expect(200);
      const empty = await d.read('receivables?search=').expect(200);
      const blank = await d.read('receivables?search=%20%20').expect(200);

      const total = (res: { body: unknown }) =>
        (res.body as { meta: { total: number } }).meta.total;
      // Other suites add and clean up orders at the same time, so totals are not compared with
      // each other; the order created above stays live, so a search that filtered everything out
      // would still leave a zero here.
      for (const res of [plain, empty, blank]) {
        expect(total(res)).toBeGreaterThan(0);
      }
      await d.read('receivables?planned=no&search=').expect(200);
    });

    it('accepts the largest page and limit and answers an empty page, not a server error', async () => {
      const res = await d
        .read('receivables?page=1000000&limit=100')
        .expect(200);
      expect((res.body as { data: unknown[] }).data).toEqual([]);
      await d.read('receivables?page=1000000&limit=100&planned=no').expect(200);
    });

    it('accepts limit 100 and every documented value', async () => {
      await d
        .read(
          'receivables?limit=100&page=1&dueState=any&balance=any&planned=yes',
        )
        .expect(200);
      await d
        .read('receivables?dueState=upcoming&balance=settled&planned=no')
        .expect(200);
    });

    it('answers 400 for an order id that is not a number', async () => {
      await d.read('orders/abc').expect(400);
    });
  });

  describe('a path id that no row can have', () => {
    const asId = (id: string) => id as unknown as number;

    it.each(['0', '-1', '2147483648', '99999999999'])(
      'answers 400 for %s on every route that takes one',
      async (id) => {
        const body = { name: 'Đợt', amount: 1000, dueDate: '2031-06-30' };
        const calls = [
          () => d.post(asId(id), body),
          () => d.patch(asId(id), { name: 'x' }),
          () => d.del(asId(id)),
          () => d.invoice(asId(id), d.invoiceBody(1000)),
          () => d.voidInvoice(asId(id)),
          () => d.collect(asId(id), d.collectionBody(1000)),
          () => d.voidCollection(asId(id)),
          () => d.read(`orders/${id}`),
        ];
        for (const call of calls) await call().expect(400);
      },
    );

    it('answers 404 for the largest id no row has', async () => {
      await d.read('orders/2147483647').expect(404);
      await d.del(2147483647).expect(404);
      await d.voidInvoice(2147483647).expect(404);
    });
  });
});
