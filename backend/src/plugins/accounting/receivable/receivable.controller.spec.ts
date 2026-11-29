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
});
