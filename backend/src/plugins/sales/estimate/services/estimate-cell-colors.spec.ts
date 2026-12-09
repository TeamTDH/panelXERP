import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

import {
  buildEstimateFixture,
  type EstimateFixture,
} from '@plugins/sales/estimate/estimate-fixture.helper-spec';
import * as revisionUtil from '@plugins/sales/estimate/utils/estimate-revision.util';
import { RequestStatus } from '@plugins/sales/request/enums/request-status.enum';
import {
  ENGINEER_A,
  ENGINEER_B,
} from '@plugins/sales/request/request-fixture.helper-spec';

import type { CellColorsDto } from '@plugins/sales/estimate/dto/cell-colors.dto';

/** One draft with one panel and one line, whose stored amount is deliberately stale. */
async function draftWithOneLine(fixture: EstimateFixture) {
  const request = fixture.requestAt(RequestStatus.ASSIGNED);
  const item = fixture.itemOf({ referencePrice: 1000 });
  const estimate = await fixture.service.create(
    { requestId: request.id },
    ENGINEER_A,
  );
  const withPanel = await fixture.editor.addPanel(
    estimate.id,
    { tag: 'P1', quantity: 1 },
    ENGINEER_A,
  );
  const view = await fixture.editor.addBomLine(
    estimate.id,
    withPanel.panels[0].id,
    { itemId: item.id, quantity: 2 },
    ENGINEER_A,
  );
  return {
    estimateId: estimate.id,
    itemId: item.id,
    lineId: view.panels[0].bomLines[0].id,
  };
}

const colors = (...changes: CellColorsDto['changes']): CellColorsDto => ({
  changes,
});

describe('EstimateEditService.saveCellColors', () => {
  let fixture: EstimateFixture;
  let draft: Awaited<ReturnType<typeof draftWithOneLine>>;

  beforeEach(async () => {
    fixture = buildEstimateFixture();
    draft = await draftWithOneLine(fixture);
  });

  const save = (dto: CellColorsDto, actor = ENGINEER_A) =>
    fixture.editor.saveCellColors(draft.estimateId, dto, actor);
  const stored = () => fixture.bomLines.rows[0].cellColors ?? {};

  it('stores and clears colors without touching the revision or any figure', async () => {
    // Data from before a rule changed: the stored amount disagrees with a recomputation, so a
    // recalculation would rewrite the line and the totals and move `updatedAt`.
    fixture.bomLines.rows[0].amount = 1;
    const revision = fixture.revisions.rows[0];
    const before = {
      updatedAt: revision.updatedAt?.getTime(),
      total: revision.total,
      updatedBy: fixture.estimates.rows[0].updatedBy,
    };
    const recalculate = jest.spyOn(revisionUtil, 'recalculateRevision');
    // The fake repository's save is already a mock holding the setup's calls: count from here.
    const saveRevision = jest.spyOn(fixture.revisions, 'save');
    saveRevision.mockClear();

    const view = await save(
      colors(
        { lineId: draft.lineId, column: 'note', color: 'yellow' },
        { lineId: draft.lineId, column: 'quantity', color: 'red' },
      ),
    );

    expect(stored()).toEqual({ note: 'yellow', quantity: 'red' });
    expect(view.panels[0].bomLines[0].cellColors).toEqual({
      note: 'yellow',
      quantity: 'red',
    });
    expect(recalculate).not.toHaveBeenCalled();
    expect(saveRevision).not.toHaveBeenCalled();
    expect(fixture.bomLines.rows[0].amount).toBe(1);
    expect({
      updatedAt: fixture.revisions.rows[0].updatedAt?.getTime(),
      total: fixture.revisions.rows[0].total,
      updatedBy: fixture.estimates.rows[0].updatedBy,
    }).toEqual(before);

    // `null` clears one cell and leaves the other.
    await save(colors({ lineId: draft.lineId, column: 'note', color: null }));
    expect(stored()).toEqual({ quantity: 'red' });
    recalculate.mockRestore();
  });

  it('serves the colors in the revision a reader opens', async () => {
    await save(
      colors({ lineId: draft.lineId, column: 'itemName', color: 'green' }),
    );

    const detail = await fixture.service.findOne(draft.estimateId, ENGINEER_A);

    expect(detail.current.panels[0].bomLines[0].cellColors).toEqual({
      itemName: 'green',
    });
  });

  it('refuses the whole request when one line is not in the revision', async () => {
    await expect(
      save(
        colors(
          { lineId: draft.lineId, column: 'note', color: 'blue' },
          { lineId: 9999, column: 'note', color: 'blue' },
        ),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(stored()).toEqual({});
  });

  it("refuses a line of another estimate's revision", async () => {
    const other = fixture.requestAt(RequestStatus.ASSIGNED);
    const second = await fixture.service.create(
      { requestId: other.id },
      ENGINEER_A,
    );
    const panel = await fixture.editor.addPanel(
      second.id,
      { tag: 'P1', quantity: 1 },
      ENGINEER_A,
    );
    const foreign = await fixture.editor.addBomLine(
      second.id,
      panel.panels[0].id,
      { itemId: draft.itemId, quantity: 1 },
      ENGINEER_A,
    );
    const foreignLine = foreign.panels[0].bomLines[0].id;

    await expect(
      save(colors({ lineId: foreignLine, column: 'note', color: 'blue' })),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(fixture.bomLines.rows.map((row) => row.cellColors ?? {})).toEqual([
      {},
      {},
    ]);
  });

  it('refuses the same cell twice in one request', async () => {
    await expect(
      save(
        colors(
          { lineId: draft.lineId, column: 'note', color: 'blue' },
          { lineId: draft.lineId, column: 'note', color: 'red' },
        ),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(stored()).toEqual({});
  });

  it('answers 409 once the revision is submitted, and changes nothing', async () => {
    await fixture.service.submit(draft.estimateId, ENGINEER_A);

    await expect(
      save(colors({ lineId: draft.lineId, column: 'note', color: 'blue' })),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(stored()).toEqual({});
  });

  it('answers 409 when the request is no longer being estimated', async () => {
    fixture.requests.rows[0].status = RequestStatus.QUOTED;

    await expect(
      save(colors({ lineId: draft.lineId, column: 'note', color: 'blue' })),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(stored()).toEqual({});
  });

  it('answers 404 to an engineer who is not assigned to the request', async () => {
    await expect(
      save(
        colors({ lineId: draft.lineId, column: 'note', color: 'blue' }),
        ENGINEER_B,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(stored()).toEqual({});
  });
});
