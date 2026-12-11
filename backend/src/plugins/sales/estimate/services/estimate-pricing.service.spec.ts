import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

import { seededRolePermissions } from '@kernel/core/database/seeds/seed-roles';
import { findMoneyKeys } from '@kernel/shared/testing/money-keys.helper-spec';

import {
  buildEstimateFixture,
  PRICER_MANAGER,
  PRICER_SALES_A,
  PRICER_SALES_B,
  type EstimateFixture,
} from '@plugins/sales/estimate/estimate-fixture.helper-spec';
import { RequestStatus } from '@plugins/sales/request/enums/request-status.enum';
import { ENGINEER_A } from '@plugins/sales/request/request-fixture.helper-spec';

const DIRECTOR = {
  userId: 50,
  role: 'director',
  permissions: seededRolePermissions('director'),
};

/**
 * A request whose estimate the engineer submitted: one panel of 2, a priced item (3 × 1,000)
 * and an item with no reference price (1 × 0), so the revision is still unpriced.
 */
async function submittedEstimate(fixture: EstimateFixture, twoFree = false) {
  const request = fixture.requestAt(RequestStatus.ASSIGNED);
  const estimate = await fixture.service.create(
    { requestId: request.id },
    ENGINEER_A,
  );
  const priced = fixture.itemOf({ referencePrice: 1000 });
  const free = fixture.itemOf();
  const view = await fixture.editor.addPanel(
    estimate.id,
    { tag: 'MSB-01', quantity: 2 },
    ENGINEER_A,
  );
  const panelId = view.panels[0].id;
  await fixture.editor.addBomLine(
    estimate.id,
    panelId,
    { itemId: priced.id, quantity: 3 },
    ENGINEER_A,
  );
  await fixture.editor.addBomLine(
    estimate.id,
    panelId,
    { itemId: free.id, quantity: 1 },
    ENGINEER_A,
  );
  const second = twoFree ? fixture.itemOf() : undefined;
  if (second) {
    await fixture.editor.addBomLine(
      estimate.id,
      panelId,
      { itemId: second.id, quantity: 1 },
      ENGINEER_A,
    );
  }
  await fixture.service.submit(estimate.id, ENGINEER_A);
  const current = (await fixture.service.findOne(estimate.id, PRICER_SALES_A))
    .current;
  return {
    request,
    estimate,
    priced,
    free,
    second,
    panelId,
    pricedLineId: current.panels[0].bomLines[0].id,
    freeLineId: current.panels[0].bomLines[1].id,
  };
}

/** The same estimate, priced to the point where `complete` succeeds. */
async function readyToComplete(fixture: EstimateFixture) {
  const made = await submittedEstimate(fixture);
  await fixture.pricing.setUnitCost(
    made.estimate.id,
    made.freeLineId,
    { unitCost: 250 },
    PRICER_SALES_A,
  );
  return made;
}

const latest = (fixture: EstimateFixture) => fixture.revisions.rows.at(-1);

describe('EstimatePricingService', () => {
  describe('the engineer submits quantities only', () => {
    it('leaves the submitted revision unpriced', async () => {
      const fixture = buildEstimateFixture();
      const { estimate } = await submittedEstimate(fixture);

      const detail = await fixture.service.findOne(estimate.id, PRICER_SALES_A);

      expect(detail.current).toMatchObject({
        status: 'submitted',
        pricedAt: null,
        pricedBy: null,
      });
      expect(detail.revisions[0]).toMatchObject({ pricedAt: null });
      expect(latest(fixture)?.pricedAt ?? null).toBeNull();
    });
  });

  describe('who may price', () => {
    it('answers 404 to a sales user who does not own the request, on every method, and changes nothing', async () => {
      const fixture = buildEstimateFixture();
      const { estimate, panelId, pricedLineId } =
        await submittedEstimate(fixture);
      const before = JSON.stringify(fixture.bomLines.rows);

      const attempts = [
        () =>
          fixture.pricing.setUnitCost(
            estimate.id,
            pricedLineId,
            { unitCost: 1 },
            PRICER_SALES_B,
          ),
        () =>
          fixture.pricing.addCostLine(
            estimate.id,
            panelId,
            { category: 'labor' as never, amount: 5 },
            PRICER_SALES_B,
          ),
        () =>
          fixture.pricing.updateCostLine(
            estimate.id,
            1,
            { amount: 5 },
            PRICER_SALES_B,
          ),
        () => fixture.pricing.deleteCostLine(estimate.id, 1, PRICER_SALES_B),
        () => fixture.pricing.complete(estimate.id, PRICER_SALES_B),
      ];
      for (const attempt of attempts) {
        await expect(attempt()).rejects.toBeInstanceOf(NotFoundException);
      }

      expect(JSON.stringify(fixture.bomLines.rows)).toBe(before);
      expect(fixture.costLines.rows).toHaveLength(0);
      expect(latest(fixture)?.pricedAt ?? null).toBeNull();
    });

    it('lets the owner, a sales manager and the director price any request they can see', async () => {
      for (const actor of [PRICER_SALES_A, PRICER_MANAGER, DIRECTOR]) {
        const fixture = buildEstimateFixture();
        const { estimate, pricedLineId } = await submittedEstimate(fixture);

        const view = await fixture.pricing.setUnitCost(
          estimate.id,
          pricedLineId,
          { unitCost: 2000 },
          actor,
        );

        expect(view.panels[0].bomLines[0]).toMatchObject({
          unitCost: 2000,
          amount: 6000,
        });
      }
    });

    it('answers 404 for an unknown estimate and for a line of another estimate', async () => {
      const fixture = buildEstimateFixture();
      const first = await submittedEstimate(fixture);
      const second = await submittedEstimate(fixture);

      await expect(
        fixture.pricing.complete(99, PRICER_SALES_A),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        fixture.pricing.setUnitCost(
          first.estimate.id,
          second.pricedLineId,
          { unitCost: 5 },
          PRICER_SALES_A,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        fixture.pricing.addCostLine(
          first.estimate.id,
          second.panelId,
          { category: 'labor' as never, amount: 5 },
          PRICER_SALES_A,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('pricing a submitted revision', () => {
    it('sets a unit cost and adds, edits and removes a cost line, recomputing every time', async () => {
      const fixture = buildEstimateFixture();
      const { estimate, panelId, pricedLineId } =
        await submittedEstimate(fixture);

      let view = await fixture.pricing.setUnitCost(
        estimate.id,
        pricedLineId,
        { unitCost: 1500.5 },
        PRICER_SALES_A,
      );
      // 3 × 1,500.5 = 4,501.5 → 4,502 per panel, two panels
      expect(view.panels[0].bomLines[0]).toMatchObject({
        unitCost: 1500.5,
        amount: 4502,
      });
      expect(view.total).toBe(9004);

      view = await fixture.pricing.addCostLine(
        estimate.id,
        panelId,
        { category: 'labor' as never, amount: 1000 },
        PRICER_SALES_A,
      );
      expect(view.panels[0]).toMatchObject({ unitCost: 5502, total: 11004 });
      const costId = view.panels[0].costLines[0].id;

      view = await fixture.pricing.updateCostLine(
        estimate.id,
        costId,
        { amount: 2000 },
        PRICER_SALES_A,
      );
      expect(view.panels[0]).toMatchObject({ unitCost: 6502, total: 13004 });

      view = await fixture.pricing.deleteCostLine(
        estimate.id,
        costId,
        PRICER_SALES_A,
      );
      expect(view.panels[0].costLines).toEqual([]);
      expect(view.total).toBe(9004);
      expect(
        (await fixture.service.findOne(estimate.id, PRICER_SALES_A)).total,
      ).toBe(9004);
      // Still a submitted revision, still unpriced.
      expect(view).toMatchObject({ status: 'submitted', pricedAt: null });
    });

    describe('setUnitCosts', () => {
      it('prices several lines in one call and recomputes the totals', async () => {
        const fixture = buildEstimateFixture();
        const { estimate, pricedLineId, freeLineId } =
          await submittedEstimate(fixture);

        const view = await fixture.pricing.setUnitCosts(
          estimate.id,
          {
            items: [
              { lineId: pricedLineId, unitCost: 2000 },
              { lineId: freeLineId, unitCost: 0.5 },
            ],
          },
          PRICER_SALES_A,
        );

        // 3 × 2,000 = 6,000 and 1 × 0.5 → 0.5 per panel, two panels
        expect(view.panels[0].bomLines[0]).toMatchObject({ unitCost: 2000 });
        expect(view.panels[0].bomLines[1]).toMatchObject({ unitCost: 0.5 });
        expect(fixture.bomLines.rows.map((row) => row.unitCost)).toEqual([
          2000, 0.5,
        ]);
        expect(view).toMatchObject({ status: 'submitted', pricedAt: null });
      });

      it('refuses a duplicate id, an empty list and too many items before taking any lock', async () => {
        const fixture = buildEstimateFixture();
        const { estimate, pricedLineId } = await submittedEstimate(fixture);
        // Building the estimate opened transactions already: count from here.
        const transaction = fixture.dataSource.transaction;
        transaction.mockClear();
        const many = Array.from({ length: 1001 }, () => ({
          lineId: pricedLineId,
          unitCost: 1,
        }));

        for (const items of [
          [
            { lineId: pricedLineId, unitCost: 1 },
            { lineId: pricedLineId, unitCost: 2 },
          ],
          [],
          many,
        ]) {
          await expect(
            fixture.pricing.setUnitCosts(
              estimate.id,
              { items },
              PRICER_SALES_A,
            ),
          ).rejects.toBeInstanceOf(BadRequestException);
        }
        expect(transaction).not.toHaveBeenCalled();
        expect(fixture.bomLines.rows[0].unitCost).toBe(1000);
      });

      it('answers 404 naming the line when one is not of the revision and stores nothing', async () => {
        const fixture = buildEstimateFixture();
        const first = await submittedEstimate(fixture);
        const second = await submittedEstimate(fixture);

        const attempt = fixture.pricing.setUnitCosts(
          first.estimate.id,
          {
            items: [
              { lineId: first.pricedLineId, unitCost: 5 },
              { lineId: second.pricedLineId, unitCost: 6 },
            ],
          },
          PRICER_SALES_A,
        );

        await expect(attempt).rejects.toBeInstanceOf(NotFoundException);
        await expect(attempt).rejects.toThrow(String(second.pricedLineId));
        expect(fixture.bomLines.rows[0].unitCost).toBe(1000);
      });

      it('rejects a total beyond the amount cap with 400 and stores nothing', async () => {
        const fixture = buildEstimateFixture();
        const { estimate, pricedLineId, freeLineId } =
          await submittedEstimate(fixture);
        fixture.panels.rows[0].quantity = 10_000;
        fixture.bomLines.rows[0].quantity = 1_000_000;

        await expect(
          fixture.pricing.setUnitCosts(
            estimate.id,
            {
              items: [
                { lineId: freeLineId, unitCost: 7 },
                { lineId: pricedLineId, unitCost: 10_000_000_000 },
              ],
            },
            PRICER_SALES_A,
          ),
        ).rejects.toBeInstanceOf(BadRequestException);

        expect(fixture.bomLines.rows.map((row) => row.unitCost)).toEqual([
          1000, 0,
        ]);
      });

      it('answers 409 once the revision is priced and when it is superseded by a draft', async () => {
        const fixture = buildEstimateFixture();
        const { estimate, pricedLineId, freeLineId } =
          await readyToComplete(fixture);
        await fixture.pricing.complete(estimate.id, PRICER_SALES_A);
        const items = [{ lineId: pricedLineId, unitCost: 9 }];

        await expect(
          fixture.pricing.setUnitCosts(estimate.id, { items }, PRICER_SALES_A),
        ).rejects.toBeInstanceOf(ConflictException);

        await fixture.service.revise(estimate.id, ENGINEER_A);
        await expect(
          fixture.pricing.setUnitCosts(
            estimate.id,
            { items: [{ lineId: freeLineId, unitCost: 9 }] },
            PRICER_SALES_A,
          ),
        ).rejects.toBeInstanceOf(ConflictException);
        expect(fixture.bomLines.rows[0].unitCost).toBe(1000);
      });

      describe('with cost line amounts', () => {
        /** The estimate of `submittedEstimate` with two cost lines on its panel. */
        async function withCostLines(fixture: EstimateFixture) {
          const made = await submittedEstimate(fixture);
          await fixture.pricing.addCostLine(
            made.estimate.id,
            made.panelId,
            { category: 'labor' as never, amount: 100 },
            PRICER_SALES_A,
          );
          const view = await fixture.pricing.addCostLine(
            made.estimate.id,
            made.panelId,
            { category: 'design' as never, amount: 200 },
            PRICER_SALES_A,
          );
          const [first, second] = view.panels[0].costLines;
          return { ...made, firstCostId: first.id, secondCostId: second.id };
        }

        it('saves unit costs and cost line amounts together, whatever the ids share', async () => {
          const fixture = buildEstimateFixture();
          const made = await withCostLines(fixture);
          // The two tables count their ids apart, so the same number may name a line of each.
          expect(made.firstCostId).toBe(made.pricedLineId);

          const view = await fixture.pricing.setUnitCosts(
            made.estimate.id,
            {
              items: [{ lineId: made.pricedLineId, unitCost: 2000 }],
              costLines: [
                { lineId: made.firstCostId, amount: 300 },
                { lineId: made.secondCostId, amount: 0 },
              ],
            },
            PRICER_SALES_A,
          );

          expect(fixture.bomLines.rows[0].unitCost).toBe(2000);
          expect(fixture.costLines.rows.map((row) => row.amount)).toEqual([
            300, 0,
          ]);
          expect(view.panels[0].costLines.map((line) => line.amount)).toEqual([
            300, 0,
          ]);
        });

        it('takes a body with cost lines only', async () => {
          const fixture = buildEstimateFixture();
          const made = await withCostLines(fixture);

          await fixture.pricing.setUnitCosts(
            made.estimate.id,
            { costLines: [{ lineId: made.secondCostId, amount: 999 }] },
            PRICER_SALES_A,
          );

          expect(fixture.costLines.rows.map((row) => row.amount)).toEqual([
            100, 999,
          ]);
          expect(fixture.bomLines.rows[0].unitCost).toBe(1000);
        });

        it('refuses a repeated cost line id, an empty body and null lists before taking any lock', async () => {
          const fixture = buildEstimateFixture();
          const made = await withCostLines(fixture);
          const transaction = fixture.dataSource.transaction;
          transaction.mockClear();

          for (const dto of [
            {
              costLines: [
                { lineId: made.firstCostId, amount: 1 },
                { lineId: made.firstCostId, amount: 2 },
              ],
            },
            {},
            { items: [], costLines: [] },
            { items: null, costLines: null },
          ]) {
            await expect(
              fixture.pricing.setUnitCosts(
                made.estimate.id,
                dto as never,
                PRICER_SALES_A,
              ),
            ).rejects.toBeInstanceOf(BadRequestException);
          }
          expect(transaction).not.toHaveBeenCalled();
          expect(fixture.costLines.rows.map((row) => row.amount)).toEqual([
            100, 200,
          ]);
        });

        it('counts both lists against the cap', async () => {
          const fixture = buildEstimateFixture();
          const made = await withCostLines(fixture);
          const items = Array.from({ length: 600 }, (_, index) => ({
            lineId: index + 1,
            unitCost: 1,
          }));
          const costLines = Array.from({ length: 401 }, (_, index) => ({
            lineId: index + 1,
            amount: 1,
          }));

          await expect(
            fixture.pricing.setUnitCosts(
              made.estimate.id,
              { items, costLines },
              PRICER_SALES_A,
            ),
          ).rejects.toBeInstanceOf(BadRequestException);
        });

        it('answers 404 naming a cost line of another estimate and stores nothing', async () => {
          const fixture = buildEstimateFixture();
          const first = await withCostLines(fixture);
          const second = await withCostLines(fixture);

          const attempt = fixture.pricing.setUnitCosts(
            first.estimate.id,
            {
              costLines: [
                { lineId: first.firstCostId, amount: 5 },
                { lineId: second.secondCostId, amount: 6 },
              ],
            },
            PRICER_SALES_A,
          );

          await expect(attempt).rejects.toBeInstanceOf(NotFoundException);
          await expect(attempt).rejects.toThrow(String(second.secondCostId));
          expect(fixture.costLines.rows.map((row) => row.amount)).toEqual([
            100, 200, 100, 200,
          ]);
        });

        it('answers 404 for a cost line of an older revision of the same estimate', async () => {
          const fixture = buildEstimateFixture();
          const made = await withCostLines(fixture);
          await fixture.service.revise(made.estimate.id, ENGINEER_A);
          await fixture.service.submit(made.estimate.id, ENGINEER_A);

          await expect(
            fixture.pricing.setUnitCosts(
              made.estimate.id,
              { costLines: [{ lineId: made.firstCostId, amount: 5 }] },
              PRICER_SALES_A,
            ),
          ).rejects.toBeInstanceOf(NotFoundException);
        });

        it('rejects a total beyond the amount cap with 400 and stores nothing', async () => {
          const fixture = buildEstimateFixture();
          const made = await withCostLines(fixture);
          fixture.panels.rows[0].quantity = 10_000;

          await expect(
            fixture.pricing.setUnitCosts(
              made.estimate.id,
              {
                items: [{ lineId: made.freeLineId, unitCost: 7 }],
                costLines: [{ lineId: made.firstCostId, amount: 1e12 }],
              },
              PRICER_SALES_A,
            ),
          ).rejects.toBeInstanceOf(BadRequestException);

          expect(fixture.costLines.rows.map((row) => row.amount)).toEqual([
            100, 200,
          ]);
          expect(fixture.bomLines.rows[1].unitCost).toBe(0);
        });

        it('answers 404 to another sales user and 409 once priced', async () => {
          const fixture = buildEstimateFixture();
          const made = await withCostLines(fixture);
          const body = { costLines: [{ lineId: made.firstCostId, amount: 9 }] };

          await expect(
            fixture.pricing.setUnitCosts(
              made.estimate.id,
              body,
              PRICER_SALES_B,
            ),
          ).rejects.toBeInstanceOf(NotFoundException);
          fixture.requests.rows[0].status = RequestStatus.QUOTED;
          await expect(
            fixture.pricing.setUnitCosts(
              made.estimate.id,
              body,
              PRICER_SALES_A,
            ),
          ).rejects.toBeInstanceOf(ConflictException);
          expect(fixture.costLines.rows[0].amount).toBe(100);
        });
      });

      it('answers 404 to another sales user and 409 once the revision is not priceable', async () => {
        const fixture = buildEstimateFixture();
        const { estimate, pricedLineId } = await submittedEstimate(fixture);
        const items = [{ lineId: pricedLineId, unitCost: 9 }];

        await expect(
          fixture.pricing.setUnitCosts(estimate.id, { items }, PRICER_SALES_B),
        ).rejects.toBeInstanceOf(NotFoundException);
        // A rolled-back transaction restores the rows, so the request is read again.
        fixture.requests.rows[0].status = RequestStatus.QUOTED;
        await expect(
          fixture.pricing.setUnitCosts(estimate.id, { items }, PRICER_SALES_A),
        ).rejects.toBeInstanceOf(ConflictException);
        expect(fixture.bomLines.rows[0].unitCost).toBe(1000);
      });
    });

    it('rejects a figure beyond the amount cap with 400 and stores nothing', async () => {
      const fixture = buildEstimateFixture();
      const { estimate, pricedLineId } = await submittedEstimate(fixture);
      // The biggest panel and line quantities, so the largest allowed unit cost breaks the cap.
      fixture.panels.rows[0].quantity = 10_000;
      fixture.bomLines.rows[0].quantity = 1_000_000;

      await expect(
        fixture.pricing.setUnitCost(
          estimate.id,
          pricedLineId,
          { unitCost: 10_000_000_000 },
          PRICER_SALES_A,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(fixture.bomLines.rows[0].unitCost).toBe(1000);
    });

    it('answers 409 unless the latest revision is submitted and the request is estimated', async () => {
      const fixture = buildEstimateFixture();
      const { request, estimate, pricedLineId, panelId } =
        await submittedEstimate(fixture);

      request.status = RequestStatus.QUOTED;
      for (const attempt of [
        () =>
          fixture.pricing.setUnitCost(
            estimate.id,
            pricedLineId,
            { unitCost: 7 },
            PRICER_SALES_A,
          ),
        () =>
          fixture.pricing.addCostLine(
            estimate.id,
            panelId,
            { category: 'labor' as never, amount: 1 },
            PRICER_SALES_A,
          ),
        () => fixture.pricing.complete(estimate.id, PRICER_SALES_A),
      ]) {
        await expect(attempt()).rejects.toBeInstanceOf(ConflictException);
      }

      request.status = RequestStatus.ESTIMATING;
      await expect(
        fixture.pricing.complete(estimate.id, PRICER_SALES_A),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(fixture.bomLines.rows[0].unitCost).toBe(1000);
      expect(latest(fixture)?.pricedAt ?? null).toBeNull();
    });

    it('answers 409 while the latest revision is a draft', async () => {
      const fixture = buildEstimateFixture();
      const { estimate } = await submittedEstimate(fixture);
      await fixture.service.revise(estimate.id, ENGINEER_A);
      const draftLine = fixture.bomLines.rows.at(-1) as { id: number };

      await expect(
        fixture.pricing.setUnitCost(
          estimate.id,
          draftLine.id,
          { unitCost: 9 },
          PRICER_SALES_A,
        ),
      ).rejects.toBeInstanceOf(ConflictException);
      await expect(
        fixture.pricing.complete(estimate.id, PRICER_SALES_A),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('complete', () => {
    it('answers 400 naming the item with no cost, then 200 once it is priced', async () => {
      const fixture = buildEstimateFixture();
      const { estimate, free, freeLineId } = await submittedEstimate(fixture);

      const refused = fixture.pricing.complete(estimate.id, PRICER_SALES_A);
      await expect(refused).rejects.toBeInstanceOf(BadRequestException);
      await expect(refused).rejects.toThrow(free.code);
      expect(latest(fixture)?.pricedAt ?? null).toBeNull();

      await fixture.pricing.setUnitCost(
        estimate.id,
        freeLineId,
        { unitCost: 250 },
        PRICER_SALES_A,
      );
      const done = await fixture.pricing.complete(estimate.id, PRICER_SALES_A);

      expect(done.pricedAt).toBeInstanceOf(Date);
      expect(done.pricedBy).toBe(PRICER_SALES_A.userId);
      expect(latest(fixture)).toMatchObject({
        status: 'submitted',
        pricedBy: PRICER_SALES_A.userId,
      });
      expect(latest(fixture)?.pricedAt).toBeInstanceOf(Date);
    });

    it('names every item with no cost, not only the first', async () => {
      const fixture = buildEstimateFixture();
      const { estimate, free, second } = await submittedEstimate(fixture, true);

      const refused = fixture.pricing.complete(estimate.id, PRICER_SALES_A);

      await expect(refused).rejects.toBeInstanceOf(BadRequestException);
      await expect(refused).rejects.toThrow(free.code);
      await expect(refused).rejects.toThrow(second?.code);
    });

    it('names a free-hand line by its name, and lets sales price it like any other line', async () => {
      const fixture = buildEstimateFixture();
      const request = fixture.requestAt(RequestStatus.ASSIGNED);
      const estimate = await fixture.service.create(
        { requestId: request.id },
        ENGINEER_A,
      );
      const view = await fixture.editor.addPanel(
        estimate.id,
        { tag: 'MSB-01', quantity: 1 },
        ENGINEER_A,
      );
      await fixture.editor.addBomLine(
        estimate.id,
        view.panels[0].id,
        { itemName: 'Cap cable', itemUnit: 'm', quantity: 2 },
        ENGINEER_A,
      );
      const submitted = await fixture.service.submit(estimate.id, ENGINEER_A);
      const lineId = submitted.current.panels[0].bomLines[0].id;

      const refused = fixture.pricing.complete(estimate.id, PRICER_SALES_A);
      await expect(refused).rejects.toBeInstanceOf(BadRequestException);
      await expect(refused).rejects.toThrow('Cap cable');

      await fixture.pricing.setUnitCost(
        estimate.id,
        lineId,
        { unitCost: 40 },
        PRICER_SALES_A,
      );
      const done = await fixture.pricing.complete(estimate.id, PRICER_SALES_A);
      expect(done.pricedAt).toBeInstanceOf(Date);
    });

    it('answers 409 to a second complete and to every price edit after the first', async () => {
      const fixture = buildEstimateFixture();
      const { estimate, panelId, pricedLineId } =
        await readyToComplete(fixture);
      const costView = await fixture.pricing.addCostLine(
        estimate.id,
        panelId,
        { category: 'labor' as never, amount: 100 },
        PRICER_SALES_A,
      );
      const costId = costView.panels[0].costLines[0].id;
      await fixture.pricing.complete(estimate.id, PRICER_SALES_A);
      const frozen = JSON.stringify([
        fixture.bomLines.rows,
        fixture.costLines.rows,
        fixture.revisions.rows,
      ]);

      for (const attempt of [
        () => fixture.pricing.complete(estimate.id, PRICER_SALES_A),
        () =>
          fixture.pricing.setUnitCost(
            estimate.id,
            pricedLineId,
            { unitCost: 1 },
            PRICER_SALES_A,
          ),
        () =>
          fixture.pricing.addCostLine(
            estimate.id,
            panelId,
            { category: 'labor' as never, amount: 1 },
            PRICER_SALES_A,
          ),
        () =>
          fixture.pricing.updateCostLine(
            estimate.id,
            costId,
            { amount: 1 },
            PRICER_SALES_A,
          ),
        () =>
          fixture.pricing.deleteCostLine(estimate.id, costId, PRICER_SALES_A),
      ]) {
        await expect(attempt()).rejects.toBeInstanceOf(ConflictException);
      }

      expect(
        JSON.stringify([
          fixture.bomLines.rows,
          fixture.costLines.rows,
          fixture.revisions.rows,
        ]),
      ).toBe(frozen);
    });

    it('returns a revision the actor may read, and notifies nobody', async () => {
      const fixture = buildEstimateFixture();
      const { estimate } = await readyToComplete(fixture);
      fixture.notifications.emit.mockClear();

      const done = await fixture.pricing.complete(estimate.id, PRICER_SALES_A);

      expect(findMoneyKeys(done)).not.toEqual([]);
      expect(done.total).toBe(2 * (3 * 1000 + 250));
      expect(fixture.notifications.emit).not.toHaveBeenCalled();
    });
  });

  describe('a new revision (revise)', () => {
    it('copies the unit costs and cost lines, starts unpriced, and is priced again after the next submit', async () => {
      const fixture = buildEstimateFixture();
      const { estimate, panelId, pricedLineId } =
        await readyToComplete(fixture);
      await fixture.pricing.setUnitCost(
        estimate.id,
        pricedLineId,
        { unitCost: 1200 },
        PRICER_SALES_A,
      );
      await fixture.pricing.addCostLine(
        estimate.id,
        panelId,
        { category: 'labor' as never, amount: 400 },
        PRICER_SALES_A,
      );
      await fixture.pricing.complete(estimate.id, PRICER_SALES_A);

      const revised = await fixture.service.revise(estimate.id, ENGINEER_A);

      expect(
        (await fixture.service.findOne(estimate.id, PRICER_SALES_A)).current,
      ).toMatchObject({
        revision: 2,
        status: 'draft',
        pricedAt: null,
        panels: [
          {
            bomLines: [{ unitCost: 1200 }, { unitCost: 250 }],
            costLines: [{ amount: 400 }],
          },
        ],
      });
      expect(revised.latestRevision).toBe(2);
      expect(findMoneyKeys(revised)).toEqual([]);

      const submitted = await fixture.service.submit(estimate.id, ENGINEER_A);
      expect(submitted.current).toMatchObject({
        revision: 2,
        status: 'submitted',
        pricedAt: null,
      });
      expect(fixture.revisions.rows.map((row) => row.pricedAt ?? null)).toEqual(
        [expect.any(Date), null],
      );
      const copiedLine = fixture.bomLines.rows.at(-2)?.id as number;
      await fixture.pricing.setUnitCost(
        estimate.id,
        copiedLine,
        { unitCost: 1300 },
        PRICER_SALES_A,
      );
      await expect(
        fixture.pricing.complete(estimate.id, PRICER_SALES_A),
      ).resolves.toMatchObject({
        revision: 2,
        pricedAt: expect.any(Date) as Date,
      });
    });
  });

  describe('the list item', () => {
    it('carries latestPricedAt: null for a draft and an unpriced submit, the time once priced', async () => {
      const fixture = buildEstimateFixture();
      const request = fixture.requestAt(RequestStatus.ASSIGNED);
      const estimate = await fixture.service.create(
        { requestId: request.id },
        ENGINEER_A,
      );
      const pricedAtOf = async () =>
        (await fixture.service.findAll({}, PRICER_SALES_A)).data[0] as {
          latestPricedAt?: Date | null;
        };

      expect((await pricedAtOf()).latestPricedAt).toBeNull();

      const item = fixture.itemOf({ referencePrice: 5 });
      const view = await fixture.editor.addPanel(
        estimate.id,
        { tag: 'P', quantity: 1 },
        ENGINEER_A,
      );
      await fixture.editor.addBomLine(
        estimate.id,
        view.panels[0].id,
        { itemId: item.id, quantity: 1 },
        ENGINEER_A,
      );
      await fixture.service.submit(estimate.id, ENGINEER_A);
      expect((await pricedAtOf()).latestPricedAt).toBeNull();

      await fixture.pricing.complete(estimate.id, PRICER_SALES_A);
      expect((await pricedAtOf()).latestPricedAt).toBeInstanceOf(Date);

      // A new draft is unpriced again, even though revision 1 stays priced.
      await fixture.service.revise(estimate.id, ENGINEER_A);
      expect((await pricedAtOf()).latestPricedAt).toBeNull();
    });
  });
});
