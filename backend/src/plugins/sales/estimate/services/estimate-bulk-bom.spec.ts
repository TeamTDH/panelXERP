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
  parts: Partial<
    Pick<BulkBomLinesDto, 'update' | 'create' | 'delete' | 'panels'>
  >,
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

  describe('deletions and panel quantities', () => {
    const lineRows = () => fixture.bomLines.rows.map((row) => row.id);

    it('deletes lines and changes a panel quantity in one transaction and one recalculation', async () => {
      const recalculate = jest.spyOn(revisionUtil, 'recalculateRevision');
      // The spy of an earlier case keeps its calls: count from here.
      recalculate.mockClear();
      fixture.dataSource.transaction.mockClear();

      const view = await save(
        batch(draft.baseUpdatedAt, {
          update: [
            { id: draft.lineIds[1], panelId: draft.panelIds[1], quantity: 5 },
          ],
          delete: [draft.lineIds[0]],
          panels: [{ id: draft.panelIds[1], quantity: 3 }],
        }),
      );

      expect(lineRows()).toEqual([draft.lineIds[1]]);
      // Panel 1 lost its only line; panel 2 is 5 × 1000 for each of 3 panels. The view of an
      // engineer carries no money, so the totals are read from the stored panels.
      expect(view.panels[0].bomLines).toEqual([]);
      expect(view.panels[1].quantity).toBe(3);
      expect(fixture.panels.rows.map((row) => row.total)).toEqual([0, 15000]);
      expect(recalculate).toHaveBeenCalledTimes(1);
      expect(fixture.dataSource.transaction).toHaveBeenCalledTimes(1);
      recalculate.mockRestore();
    });

    it('works with only deletions, or only panel quantities', async () => {
      const first = await save(
        batch(draft.baseUpdatedAt, { delete: [draft.lineIds[0]] }),
      );
      expect(lineRows()).toEqual([draft.lineIds[1]]);

      await save(
        batch(first.updatedAt, {
          panels: [{ id: draft.panelIds[0], quantity: 4 }],
        }),
      );
      expect(fixture.panels.rows[0].quantity).toBe(4);
    });

    it('lowers the unverified AI count when an unverified AI line goes', async () => {
      fixture.bomLines.rows[0].isAiGenerated = true;
      fixture.bomLines.rows[0].isVerified = false;

      const view = await save(
        batch(draft.baseUpdatedAt, { delete: [draft.lineIds[0]] }),
      );

      expect(view.unverifiedAiCount).toBe(0);
    });

    it('lets a deletion and a new line share a panel', async () => {
      await save(
        batch(draft.baseUpdatedAt, {
          delete: [draft.lineIds[0]],
          create: [
            { panelId: draft.panelIds[0], itemId: draft.itemId, quantity: 7 },
          ],
        }),
      );

      const inPanel = fixture.bomLines.rows.filter(
        (row) => row.panelId === draft.panelIds[0],
      );
      expect(inPanel.map((row) => row.quantity)).toEqual([7]);
      expect(lineRows()).not.toContain(draft.lineIds[0]);
    });

    it('bumps updatedAt even when a panel quantity stays as it was', async () => {
      const view = await save(
        batch(draft.baseUpdatedAt, {
          panels: [{ id: draft.panelIds[0], quantity: 1 }],
        }),
      );

      expect(view.updatedAt.getTime()).toBeGreaterThan(
        draft.baseUpdatedAt.getTime(),
      );
    });

    it.each([
      [
        'the same line deleted twice',
        (d: typeof draft) => ({ delete: [d.lineIds[0], d.lineIds[0]] }),
      ],
      [
        'a line both changed and deleted',
        (d: typeof draft) => ({
          update: [{ id: d.lineIds[0], panelId: d.panelIds[0], quantity: 2 }],
          delete: [d.lineIds[0]],
        }),
      ],
      [
        'the same panel twice',
        (d: typeof draft) => ({
          panels: [
            { id: d.panelIds[0], quantity: 2 },
            { id: d.panelIds[0], quantity: 3 },
          ],
        }),
      ],
    ])('refuses %s and changes nothing', async (_label, build) => {
      const before = stored();
      const quantities = fixture.panels.rows.map((row) => row.quantity);

      await expect(
        save(batch(draft.baseUpdatedAt, build(draft))),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(stored()).toEqual(before);
      expect(fixture.panels.rows.map((row) => row.quantity)).toEqual(
        quantities,
      );
    });

    it('refuses a line or a panel that is not in the revision', async () => {
      const other = await draftWithTwoPanels(fixture);
      const before = stored();

      await expect(
        save(batch(draft.baseUpdatedAt, { delete: [other.lineIds[0]] })),
      ).rejects.toThrow('Line not found');
      await expect(
        save(
          batch(draft.baseUpdatedAt, {
            panels: [{ id: other.panelIds[0], quantity: 2 }],
          }),
        ),
      ).rejects.toThrow('Panel not found');

      expect(stored().slice(0, before.length)).toEqual(before);
    });

    it('counts every kind of change towards the 200 limit', async () => {
      const update = Array.from({ length: 100 }, (_, n) => ({
        id: n + 1,
        panelId: draft.panelIds[0],
        quantity: 1,
      }));
      const remove = Array.from({ length: 101 }, (_, n) => n + 500);

      await expect(
        save(batch(draft.baseUpdatedAt, { update, delete: remove })),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('puts every line back when a later part of the save fails', async () => {
      const before = stored();
      const quantities = fixture.panels.rows.map((row) => row.quantity);

      await expect(
        save(
          batch(draft.baseUpdatedAt, {
            delete: [draft.lineIds[0]],
            panels: [{ id: draft.panelIds[1], quantity: 6 }],
            // The new line fails after the deletion and the panel change were applied.
            create: [{ panelId: 9999, itemId: draft.itemId, quantity: 1 }],
          }),
        ),
      ).rejects.toThrow('Panel not found');

      expect(stored()).toEqual(before);
      expect(fixture.panels.rows.map((row) => row.quantity)).toEqual(
        quantities,
      );
    });

    it('answers 409 and deletes nothing from a stale base or a submitted revision', async () => {
      await save(
        batch(draft.baseUpdatedAt, {
          update: [
            { id: draft.lineIds[0], panelId: draft.panelIds[0], quantity: 4 },
          ],
        }),
      );
      const before = stored();

      await expect(
        save(batch(draft.baseUpdatedAt, { delete: [draft.lineIds[1]] })),
      ).rejects.toBeInstanceOf(ConflictException);

      await fixture.service.submit(draft.estimateId, ENGINEER_A);
      const reread = await fixture.service.findOne(
        draft.estimateId,
        ENGINEER_A,
      );
      await expect(
        save(
          batch(reread.current.updatedAt, {
            delete: [draft.lineIds[1]],
            panels: [{ id: draft.panelIds[0], quantity: 9 }],
          }),
        ),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(stored()).toEqual(before);
      expect(fixture.panels.rows[0].quantity).toBe(1);
    });
  });
  describe('identity of a saved line', () => {
    const line = () => fixture.bomLines.rows[0];
    const relink = (itemId: number, extra: object = {}) =>
      save(
        batch(draft.baseUpdatedAt, {
          update: [
            {
              id: draft.lineIds[0],
              panelId: draft.panelIds[0],
              itemId,
              ...extra,
            },
          ],
        }),
      );
    /** The line the first panel holds, turned into a free line. */
    const makeFree = () =>
      Object.assign(line(), {
        itemId: null,
        itemCode: '',
        itemName: 'Old name',
        itemBrand: 'Old brand',
        itemUnit: 'm',
        unitCost: 0,
      });

    it('relinks the line to another catalog item and keeps quantity and note', async () => {
      const other = fixture.itemOf({
        referencePrice: 2500,
        brand: 'ABB',
        unit: 'Bộ',
      });
      line().note = 'keep me';
      line().cellColors = { quantity: 'red' };

      await relink(other.id, { quantity: 4 });

      expect(line()).toMatchObject({
        itemId: other.id,
        itemCode: other.code,
        itemName: other.name,
        itemBrand: 'ABB',
        itemUnit: 'Bộ',
        unitCost: 2500,
        quantity: 4,
        note: 'keep me',
        cellColors: { quantity: 'red' },
      });
      // 4 × 2500 on the first panel: the price is the new item's reference price.
      expect(fixture.panels.rows[0].total).toBe(10000);
    });

    it('marks an AI line verified and clears its AI note and confidence', async () => {
      const other = fixture.itemOf({ referencePrice: 10 });
      Object.assign(line(), {
        isAiGenerated: true,
        isVerified: false,
        aiNote: 'guess',
        aiConfidence: 0.92,
      });

      await relink(other.id);

      expect(line()).toMatchObject({
        isAiGenerated: true,
        isVerified: true,
        aiNote: null,
        aiConfidence: null,
      });
    });

    it('ignores the identity of the item the line already has', async () => {
      line().unitCost = 777;
      line().itemName = 'Renamed in catalog since';

      await relink(draft.itemId);

      expect(line().unitCost).toBe(777);
      expect(line().itemName).toBe('Renamed in catalog since');
    });

    it('answers 404 and writes nothing when the item is not live', async () => {
      const gone = fixture.itemOf({ isDeleted: true });
      const before = stored();

      await expect(
        save(
          batch(draft.baseUpdatedAt, {
            update: [
              { id: draft.lineIds[1], panelId: draft.panelIds[1], quantity: 9 },
              {
                id: draft.lineIds[0],
                panelId: draft.panelIds[0],
                itemId: gone.id,
              },
            ],
          }),
        ),
      ).rejects.toThrow('active catalog item');
      await expect(relink(987654)).rejects.toThrow('active catalog item');

      expect(stored()).toEqual(before);
    });

    it('edits name, brand and unit of a free line, trimmed, an empty brand becoming null', async () => {
      makeFree();

      await save(
        batch(draft.baseUpdatedAt, {
          update: [
            {
              id: draft.lineIds[0],
              panelId: draft.panelIds[0],
              itemName: '  Cable 3x2.5  ',
              itemBrand: '   ',
              itemUnit: ' m ',
            },
          ],
        }),
      );

      expect(line()).toMatchObject({
        itemId: null,
        itemName: 'Cable 3x2.5',
        itemBrand: null,
        itemUnit: 'm',
      });
    });

    it('turns a free line into a catalog line when it gets an itemId', async () => {
      makeFree();
      const other = fixture.itemOf({ referencePrice: 50 });

      await relink(other.id);

      expect(line()).toMatchObject({
        itemId: other.id,
        itemCode: other.code,
        itemName: other.name,
        unitCost: 50,
      });
    });

    it.each([
      ['an empty name', { itemName: '  ' }, true],
      ['an empty unit', { itemUnit: '' }, true],
      ['a name on a line that has an item', { itemName: 'X' }, false],
      ['a brand on a line that has an item', { itemBrand: 'X' }, false],
      ['a unit on a line that has an item', { itemUnit: 'X' }, false],
      ['a null brand on a line that has an item', { itemBrand: null }, false],
    ])('answers 400 and writes nothing for %s', async (_label, part, free) => {
      if (free) makeFree();
      const before = stored();

      await expect(
        save(
          batch(draft.baseUpdatedAt, {
            update: [
              { id: draft.lineIds[1], panelId: draft.panelIds[1], quantity: 9 },
              { id: draft.lineIds[0], panelId: draft.panelIds[0], ...part },
            ],
          }),
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(stored()).toEqual(before);
    });

    it('answers 400 when a name comes together with an itemId', async () => {
      makeFree();
      const other = fixture.itemOf();
      const before = stored();

      await expect(
        relink(other.id, { itemName: 'Both' }),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(stored()).toEqual(before);
      expect(line().itemId).toBeNull();
    });
  });
});
