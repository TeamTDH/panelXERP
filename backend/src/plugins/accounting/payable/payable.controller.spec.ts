import {
  openPayableHarness,
  type PayableActor,
  type PayableHarness,
} from '@plugins/accounting/payable/payable-db.helper-spec';
import { describeWithDatabase } from '@plugins/accounting/receivable/receivable-db.helper-spec';

/**
 * The supplier invoice routes over HTTP against the real Postgres of the compose stack: no
 * payable scope exists outside the accountant, the director and admin.
 */
describeWithDatabase('Payable routes (real Postgres)', () => {
  jest.setTimeout(120_000);

  let d: PayableHarness;

  beforeAll(async () => {
    d = await openPayableHarness();
  });

  afterAll(async () => {
    await d?.close();
  });

  const refused: PayableActor[] = [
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
  const allowed: PayableActor[] = ['accountant', 'director', 'admin'];

  describe.each(refused)('%s', (actor) => {
    it('is refused on both routes (403) and nothing is written or voided', async () => {
      const { purchaseOrderId } = await d.newPurchaseOrder();
      const id = await d.recorded(purchaseOrderId, 100);

      await d.invoice(purchaseOrderId, d.invoiceBody(100), actor).expect(403);
      await d.voidInvoice(id, undefined, actor).expect(403);

      const rows = await d.rows(purchaseOrderId);
      expect(rows).toHaveLength(1);
      expect(rows[0].voided_at).toBeNull();
    });
  });

  describe.each(allowed)('%s', (actor) => {
    it('records and voids a supplier invoice', async () => {
      const { purchaseOrderId } = await d.newPurchaseOrder();

      const created = await d
        .invoice(purchaseOrderId, d.invoiceBody(100), actor)
        .expect(201);
      await d
        .voidInvoice((created.body as { id: number }).id, undefined, actor)
        .expect(200);
    });
  });

  describe('a path id that no row can have', () => {
    const asId = (id: string) => id as unknown as number;

    it.each(['abc', '0', '-1', '2147483648', '99999999999'])(
      'answers 400 for %s on both routes',
      async (id) => {
        await d.invoice(asId(id), d.invoiceBody(100)).expect(400);
        await d.voidInvoice(asId(id)).expect(400);
      },
    );

    it('answers 404 for the largest id no row has', async () => {
      await d.invoice(2147483647, d.invoiceBody(100)).expect(404);
      await d.voidInvoice(2147483647).expect(404);
    });
  });
});
