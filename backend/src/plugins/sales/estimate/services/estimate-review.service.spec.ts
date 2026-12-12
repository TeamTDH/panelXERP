import { ConflictException, NotFoundException } from '@nestjs/common';

import { findMoneyKeys } from '@kernel/shared/testing/money-keys.helper-spec';

import {
  buildEstimateFixture,
  PRICER_SALES_A,
  type EstimateFixture,
} from '@plugins/sales/estimate/estimate-fixture.helper-spec';
import { RequestStatus } from '@plugins/sales/request/enums/request-status.enum';
import {
  ENGINEER_A,
  ENGINEER_B,
} from '@plugins/sales/request/request-fixture.helper-spec';

const LEAD = {
  userId: 40,
  role: 'engineeringLead',
  permissions: ['estimate:update', 'request:read'],
};

/** A draft estimate of one panel and one catalog line, built by engineer A. */
async function draft(fixture: EstimateFixture) {
  const request = fixture.requestAt(RequestStatus.ASSIGNED);
  const estimate = await fixture.service.create(
    { requestId: request.id },
    ENGINEER_A,
  );
  const panel = await fixture.editor.addPanel(
    estimate.id,
    { tag: 'MSB-01', quantity: 2 },
    ENGINEER_A,
  );
  const item = fixture.itemOf({ referencePrice: 1000 });
  const view = await fixture.editor.addBomLine(
    estimate.id,
    panel.panels[0].id,
    { itemId: item.id, quantity: 4 },
    ENGINEER_A,
  );
  return {
    request,
    estimateId: estimate.id,
    panelId: panel.panels[0].id,
    lineId: view.panels[0].bomLines[0].id,
  };
}

const revisionRow = (fixture: EstimateFixture) =>
  fixture.revisions.rows[fixture.revisions.rows.length - 1];

const mark = (
  fixture: EstimateFixture,
  ids: { estimateId: number; lineId: number },
  actor = ENGINEER_A,
  reviewed = true,
  baseUpdatedAt = revisionRow(fixture).updatedAt,
) =>
  fixture.review.setReview(
    ids.estimateId,
    ids.lineId,
    { reviewed, baseUpdatedAt },
    actor,
  );

describe('EstimateReviewService', () => {
  it('stores who reviewed a line and when, without touching the revision', async () => {
    const fixture = buildEstimateFixture();
    const ids = await draft(fixture);
    const before = { ...revisionRow(fixture) };

    const view = await mark(fixture, ids);

    const line = view.panels[0].bomLines[0];
    expect(line.reviewedBy).toBe(ENGINEER_A.userId);
    expect(line.reviewedByName).toBe('Engineer A');
    expect(line.reviewedAt).toBeInstanceOf(Date);
    expect(revisionRow(fixture).updatedAt).toEqual(before.updatedAt);
    expect(revisionRow(fixture).total).toBe(before.total);
  });

  it('keeps the first mark when another writer marks it again', async () => {
    const fixture = buildEstimateFixture();
    const ids = await draft(fixture);
    const first = (await mark(fixture, ids)).panels[0].bomLines[0];

    const again = (await mark(fixture, ids, LEAD)).panels[0].bomLines[0];

    expect(again.reviewedBy).toBe(first.reviewedBy);
    expect(again.reviewedAt).toEqual(first.reviewedAt);
  });

  it('lets any writer remove the mark', async () => {
    const fixture = buildEstimateFixture();
    const ids = await draft(fixture);
    await mark(fixture, ids);

    const view = await mark(fixture, ids, LEAD, false);

    const line = view.panels[0].bomLines[0];
    expect(line.reviewedBy).toBeNull();
    expect(line.reviewedByName).toBeNull();
    expect(line.reviewedAt).toBeNull();
  });

  it('marks a line of the submitted revision and leaks no price', async () => {
    const fixture = buildEstimateFixture();
    const ids = await draft(fixture);
    await fixture.service.submit(ids.estimateId, ENGINEER_A);

    const view = await mark(fixture, ids, LEAD);

    expect(view.status).toBe('submitted');
    expect(view.panels[0].bomLines[0].reviewedByName).toBe('Lead');
    expect(findMoneyKeys(view)).toEqual([]);
  });

  it('refuses whoever may not write the estimate', async () => {
    const fixture = buildEstimateFixture();
    const ids = await draft(fixture);

    await expect(mark(fixture, ids, ENGINEER_B)).rejects.toThrow(
      NotFoundException,
    );
    await expect(mark(fixture, ids, PRICER_SALES_A)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('refuses a stale baseUpdatedAt with the wording the client maps', async () => {
    const fixture = buildEstimateFixture();
    const ids = await draft(fixture);

    await expect(
      mark(fixture, ids, ENGINEER_A, true, new Date(0)),
    ).rejects.toThrow('changed since you opened');
    expect(fixture.bomLines.rows[0].reviewedAt ?? null).toBeNull();
  });

  it('refuses a line of a superseded or older revision', async () => {
    const fixture = buildEstimateFixture();
    const ids = await draft(fixture);
    await fixture.service.submit(ids.estimateId, ENGINEER_A);
    await fixture.service.revise(ids.estimateId, ENGINEER_A);
    await fixture.editor.addPanel(
      ids.estimateId,
      { tag: 'MSB-02', quantity: 1 },
      ENGINEER_A,
    );

    await expect(mark(fixture, ids)).rejects.toThrow(NotFoundException);
  });

  it('refuses once the request is past estimating', async () => {
    const fixture = buildEstimateFixture();
    const ids = await draft(fixture);
    fixture.requests.rows[0].status = RequestStatus.QUOTED;

    await expect(mark(fixture, ids)).rejects.toThrow(ConflictException);
  });
});

/** A reviewed free-hand line: the only kind whose name, brand and unit can be edited. */
async function reviewedFreeLine(fixture: EstimateFixture) {
  const ids = await draft(fixture);
  const view = await fixture.editor.addBomLine(
    ids.estimateId,
    ids.panelId,
    { itemName: 'Busbar', itemBrand: 'ABB', itemUnit: 'm', quantity: 4 },
    ENGINEER_A,
  );
  const lineId = Math.max(...view.panels[0].bomLines.map((line) => line.id));
  await mark(fixture, { estimateId: ids.estimateId, lineId });
  return { ...ids, lineId };
}

const markOf = (fixture: EstimateFixture, lineId: number) =>
  fixture.bomLines.rows.find((row) => row.id === lineId)?.reviewedAt ?? null;

describe('review mark lifecycle', () => {
  it.each([
    ['quantity', { quantity: 7 }],
    ['name', { itemName: 'Busbar 2' }],
    ['brand', { itemBrand: 'LS' }],
    ['unit', { itemUnit: 'bộ' }],
  ])('clears the mark when the %s changes', async (_field, change) => {
    const fixture = buildEstimateFixture();
    const ids = await reviewedFreeLine(fixture);

    await fixture.editor.bulkSaveBomLines(
      ids.estimateId,
      {
        baseUpdatedAt: revisionRow(fixture).updatedAt,
        update: [{ id: ids.lineId, panelId: ids.panelId, ...change }],
      },
      ENGINEER_A,
    );

    expect(markOf(fixture, ids.lineId)).toBeNull();
    expect(
      fixture.bomLines.rows.find((row) => row.id === ids.lineId)?.reviewedBy,
    ).toBeNull();
  });

  it('clears the mark when the line is relinked to another item', async () => {
    const fixture = buildEstimateFixture();
    const ids = await draft(fixture);
    await mark(fixture, ids);
    const other = fixture.itemOf();

    await fixture.editor.bulkSaveBomLines(
      ids.estimateId,
      {
        baseUpdatedAt: revisionRow(fixture).updatedAt,
        update: [{ id: ids.lineId, panelId: ids.panelId, itemId: other.id }],
      },
      ENGINEER_A,
    );

    expect(markOf(fixture, ids.lineId)).toBeNull();
  });

  it('clears the mark on a single-line edit', async () => {
    const fixture = buildEstimateFixture();
    const ids = await draft(fixture);
    await mark(fixture, ids);

    await fixture.editor.updateBomLine(
      ids.estimateId,
      ids.lineId,
      { quantity: 9 },
      ENGINEER_A,
    );

    expect(markOf(fixture, ids.lineId)).toBeNull();
  });

  it('keeps the mark when the same values are sent again, or only the note', async () => {
    const fixture = buildEstimateFixture();
    const ids = await reviewedFreeLine(fixture);

    await fixture.editor.bulkSaveBomLines(
      ids.estimateId,
      {
        baseUpdatedAt: revisionRow(fixture).updatedAt,
        update: [
          {
            id: ids.lineId,
            panelId: ids.panelId,
            quantity: 4,
            itemName: 'Busbar',
            itemBrand: 'ABB',
            itemUnit: 'm',
            note: 'checked on site',
          },
        ],
      },
      ENGINEER_A,
    );

    expect(markOf(fixture, ids.lineId)).toBeInstanceOf(Date);
  });

  it('keeps the mark across a cell color, a panel quantity and a price', async () => {
    const fixture = buildEstimateFixture();
    const ids = await draft(fixture);
    await mark(fixture, ids);

    await fixture.editor.saveCellColors(
      ids.estimateId,
      {
        changes: [{ lineId: ids.lineId, column: 'quantity', color: 'yellow' }],
      },
      ENGINEER_A,
    );
    await fixture.editor.updatePanel(
      ids.estimateId,
      ids.panelId,
      { quantity: 5 },
      ENGINEER_A,
    );
    await fixture.service.submit(ids.estimateId, ENGINEER_A);
    await fixture.pricing.setUnitCosts(
      ids.estimateId,
      { items: [{ lineId: ids.lineId, unitCost: 2500 }] },
      PRICER_SALES_A,
    );

    expect(markOf(fixture, ids.lineId)).toBeInstanceOf(Date);
  });

  it('carries the mark, with who and when, to a new revision', async () => {
    const fixture = buildEstimateFixture();
    const ids = await draft(fixture);
    await mark(fixture, ids, LEAD);
    const first = fixture.bomLines.rows[0];
    await fixture.service.submit(ids.estimateId, ENGINEER_A);

    await fixture.service.revise(ids.estimateId, ENGINEER_A);

    const copy = fixture.bomLines.rows[fixture.bomLines.rows.length - 1];
    expect(copy.id).not.toBe(first.id);
    expect(copy.reviewedBy).toBe(LEAD.userId);
    expect(copy.reviewedByName).toBe('Lead');
    expect(copy.reviewedAt).toEqual(first.reviewedAt);
  });
});
