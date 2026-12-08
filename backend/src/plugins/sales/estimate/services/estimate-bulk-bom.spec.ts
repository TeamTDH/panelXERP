import { BadRequestException, ConflictException } from '@nestjs/common';

import {
  buildEstimateFixture,
  type EstimateFixture,
} from '@plugins/sales/estimate/estimate-fixture.helper-spec';
import * as revisionUtil from '@plugins/sales/estimate/utils/estimate-revision.util';
import { RequestStatus } from '@plugins/sales/request/enums/request-status.enum';
import { ENGINEER_A } from '@plugins/sales/request/request-fixture.helper-spec';

import type { BulkBomLinesDto } from '@plugins/sales/estimate/dto/bulk-bom-lines.dto';

/** A draft with two panels holding one line each, and the `updatedAt` a client would hold. */
async function draftWithTwoPanels(fixture: EstimateFixture) {
  const request = fixture.requestAt(RequestStatus.ASSIGNED);
  const item = fixture.itemOf({ referencePrice: 1000 });
  const { editor } = fixture;
  const estimate = await fixture.service.create(
    { requestId: request.id },
    ENGINEER_A,
  );
  await editor.addPanel(estimate.id, { tag: 'P1', quantity: 1 }, ENGINEER_A);
  const withPanels = await editor.addPanel(
    estimate.id,
    { tag: 'P2', quantity: 1 },
    ENGINEER_A,
  );
  const [p1, p2] = withPanels.panels;
  await editor.addBomLine(
    estimate.id,
    p1.id,
    { itemId: item.id, quantity: 1 },
    ENGINEER_A,
  );
  const view = await editor.addBomLine(
    estimate.id,
    p2.id,
    { itemId: item.id, quantity: 2 },
    ENGINEER_A,
  );
  return {
    estimateId: estimate.id,
    itemId: item.id,
    panelIds: [p1.id, p2.id],
    lineIds: view.panels.map((panel) => panel.bomLines[0].id),
    baseUpdatedAt: view.updatedAt,
  };
}

const batch = (
  baseUpdatedAt: Date,
  parts: Partial<Pick<BulkBomLinesDto, 'update' | 'create'>>,
): BulkBomLinesDto => ({ baseUpdatedAt, update: [], create: [], ...parts });

describe('EstimateEditService.bulkSaveBomLines', () => {
  let fixture: EstimateFixture;
  let draft: Awaited<ReturnType<typeof draftWithTwoPanels>>;

  beforeEach(async () => {
    fixture = buildEstimateFixture();
    draft = await draftWithTwoPanels(fixture);
  });

  const save = (dto: BulkBomLinesDto) =>
    fixture.editor.bulkSaveBomLines(draft.estimateId, dto, ENGINEER_A);
  const stored = () =>
    fixture.bomLines.rows.map((row) => ({
      id: row.id,
      quantity: row.quantity,
      note: row.note ?? null,
    }));

  it('applies a valid batch', async () => {
    const view = await save(
      batch(draft.baseUpdatedAt, {
        update: [
          {
            id: draft.lineIds[0],
            panelId: draft.panelIds[0],
            quantity: 5,
            note: 'checked',
          },
        ],
        create: [
          { panelId: draft.panelIds[0], itemId: draft.itemId, quantity: 3 },
        ],
      }),
    );

    expect(view.panels[0].bomLines).toHaveLength(2);
    expect(stored()).toEqual(
      expect.arrayContaining([
        { id: draft.lineIds[0], quantity: 5, note: 'checked' },
      ]),
    );
    // 5 × 1000 + 3 × 1000 on the first panel, 2 × 1000 on the second, one panel each.
    const amounts = fixture.panels.rows.map((panel) => panel.total);
    expect(amounts).toEqual([8000, 2000]);
  });

  it('saves lines across panels', async () => {
    await save(
      batch(draft.baseUpdatedAt, {
        update: [
          { id: draft.lineIds[0], panelId: draft.panelIds[0], quantity: 7 },
          { id: draft.lineIds[1], panelId: draft.panelIds[1], quantity: 9 },
        ],
      }),
    );

    expect(stored().map((line) => line.quantity)).toEqual([7, 9]);
  });

  it('recalculates once', async () => {
    const recalculate = jest.spyOn(revisionUtil, 'recalculateRevision');
    fixture.dataSource.transaction.mockClear();

    await save(
      batch(draft.baseUpdatedAt, {
        update: [
          { id: draft.lineIds[0], panelId: draft.panelIds[0], quantity: 7 },
          { id: draft.lineIds[1], panelId: draft.panelIds[1], quantity: 9 },
        ],
        create: [
          { panelId: draft.panelIds[1], itemId: draft.itemId, quantity: 1 },
        ],
      }),
    );

    // Three changes, one transaction, one recalculation.
    expect(recalculate).toHaveBeenCalledTimes(1);
    expect(fixture.dataSource.transaction).toHaveBeenCalledTimes(1);
  });

  it('rolls back on one bad line', async () => {
    const before = stored();

    await expect(
      save(
        batch(draft.baseUpdatedAt, {
          update: [
            { id: draft.lineIds[0], panelId: draft.panelIds[0], quantity: 7 },
          ],
          create: [{ panelId: 9999, itemId: draft.itemId, quantity: 1 }],
        }),
      ),
    ).rejects.toThrow('Panel not found');

    expect(stored()).toEqual(before);
  });

  it('rejects foreign panel or line id', async () => {
    const other = await draftWithTwoPanels(fixture);
    const before = stored();

    // A line of another estimate, and a line sitting in a different panel than the one named.
    await expect(
      save(
        batch(draft.baseUpdatedAt, {
          update: [
            { id: other.lineIds[0], panelId: other.panelIds[0], quantity: 2 },
          ],
        }),
      ),
    ).rejects.toThrow('Line not found');
    await expect(
      save(
        batch(draft.baseUpdatedAt, {
          update: [
            { id: draft.lineIds[0], panelId: draft.panelIds[1], quantity: 2 },
          ],
        }),
      ),
    ).rejects.toThrow('Line not found');
    await expect(
      save(
        batch(draft.baseUpdatedAt, {
          create: [
            { panelId: other.panelIds[0], itemId: draft.itemId, quantity: 1 },
          ],
        }),
      ),
    ).rejects.toThrow('Panel not found');

    expect(stored().slice(0, before.length)).toEqual(before);
  });

  it('rejects empty and over-200 batch', async () => {
    await expect(save(batch(draft.baseUpdatedAt, {}))).rejects.toThrow(
      BadRequestException,
    );

    const line = (n: number) => ({
      id: n + 1,
      panelId: draft.panelIds[0],
      quantity: 1,
    });
    const half = Array.from({ length: 150 }, (_, n) => n);
    await expect(
      save(
        batch(draft.baseUpdatedAt, {
          update: half.map(line),
          create: half.map(() => ({
            panelId: draft.panelIds[0],
            itemId: draft.itemId,
            quantity: 1,
          })),
        }),
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      save(
        batch(draft.baseUpdatedAt, {
          update: [
            { id: draft.lineIds[0], panelId: draft.panelIds[0], quantity: 1 },
            { id: draft.lineIds[0], panelId: draft.panelIds[0], quantity: 2 },
          ],
        }),
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('409 on submitted revision', async () => {
    await fixture.service.submit(draft.estimateId, ENGINEER_A);
    const before = stored();

    await expect(
      save(
        batch(draft.baseUpdatedAt, {
          update: [
            { id: draft.lineIds[0], panelId: draft.panelIds[0], quantity: 7 },
          ],
        }),
      ),
    ).rejects.toThrow(ConflictException);

    expect(stored()).toEqual(before);
  });

  it('409 on stale baseUpdatedAt', async () => {
    // Someone else saves first and moves the revision on.
    await save(
      batch(draft.baseUpdatedAt, {
        update: [
          { id: draft.lineIds[0], panelId: draft.panelIds[0], quantity: 4 },
        ],
      }),
    );
    const before = stored();

    await expect(
      save(
        batch(draft.baseUpdatedAt, {
          update: [
            { id: draft.lineIds[0], panelId: draft.panelIds[0], quantity: 8 },
          ],
        }),
      ),
    ).rejects.toThrow(ConflictException);

    expect(stored()).toEqual(before);
  });

  it('note-only edit bumps updatedAt', async () => {
    const view = await save(
      batch(draft.baseUpdatedAt, {
        update: [
          { id: draft.lineIds[0], panelId: draft.panelIds[0], note: 'only' },
        ],
      }),
    );

    expect(view.updatedAt.getTime()).toBeGreaterThan(
      draft.baseUpdatedAt.getTime(),
    );
  });
});
