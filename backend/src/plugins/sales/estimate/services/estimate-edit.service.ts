import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, In } from 'typeorm';

import { uniqueViolationConflict } from '@shared/utils/db-error.util';

import {
  requireText,
  trimToNull,
} from '@plugins/sales/_shared/utils/text.util';
import {
  CreateBomLineDto,
  UpdateBomLineDto,
} from '@plugins/sales/estimate/dto/bom-line.dto';
import {
  BulkBomLinesDto,
  BulkUpdateBomLineDto,
  MAX_BULK_BOM_CHANGES,
} from '@plugins/sales/estimate/dto/bulk-bom-lines.dto';
import { CellColorsDto } from '@plugins/sales/estimate/dto/cell-colors.dto';
import {
  CreatePanelDto,
  UpdatePanelDto,
} from '@plugins/sales/estimate/dto/panel.dto';
import { EstimateBomLine } from '@plugins/sales/estimate/entities/estimate-bom-line.entity';
import { EstimateCostLine } from '@plugins/sales/estimate/entities/estimate-cost-line.entity';
import { EstimatePanel } from '@plugins/sales/estimate/entities/estimate-panel.entity';
import { EstimateRevision } from '@plugins/sales/estimate/entities/estimate-revision.entity';
import { Estimate } from '@plugins/sales/estimate/entities/estimate.entity';
import { EstimateService } from '@plugins/sales/estimate/services/estimate.service';
import { presentRevision } from '@plugins/sales/estimate/utils/estimate-price-visibility.util';
import {
  lineOfRevision,
  loadRevisionView,
  panelOfRevision,
  recalculateRevision,
  type EstimateRevisionView,
} from '@plugins/sales/estimate/utils/estimate-revision.util';

import type { AuthUserPayload } from '@kernel/core/auth/decorators/auth.decorators';
import type { EntityManager, Repository } from 'typeorm';

/** What an edit works on: the manager of its transaction and the locked, editable draft. */
interface DraftContext {
  manager: EntityManager;
  revision: EstimateRevision;
}

/** The catalog columns a BOM line copies; read here because the catalog entity is not importable. */
interface LockedItem {
  id: number;
  code: string;
  name: string;
  brand: string | null;
  unit: string;
  /** 0 when the item has no reference price. */
  referencePrice: number;
}

/** The values of a line a reviewer looks at; a change to any of them voids the mark. */
const reviewedContent = (line: EstimateBomLine): string =>
  JSON.stringify([
    line.itemId,
    line.itemName,
    line.itemBrand ?? null,
    line.itemUnit,
    line.quantity,
  ]);

/**
 * Edits of the draft revision: panels and BOM lines, by quantity only; sales prices the costs
 * once the revision is submitted. Every edit runs in one
 * transaction that locks the estimate (and its request), so it cannot interleave with a submit
 * or a revise, refuses a revision that is no longer a draft, and ends by recomputing every
 * figure on the server. Each returns the whole revision as it now stands, as the actor may see
 * it (an actor without the price scope gets no price key).
 */
@Injectable()
export class EstimateEditService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly estimates: EstimateService,
  ) {}

  addPanel(
    id: number,
    dto: CreatePanelDto,
    actor: AuthUserPayload,
  ): Promise<EstimateRevisionView> {
    return this.edit(id, actor, async ({ manager, revision }) => {
      const tag = requireText(dto.tag, 'Tag is required.');
      await this.assertTagFree(manager, revision.id, tag);
      const repo = manager.getRepository(EstimatePanel);
      await this.savePanel(
        repo,
        repo.create({
          revisionId: revision.id,
          tag,
          description: trimToNull(dto.description),
          quantity: dto.quantity,
          unitCost: 0,
          total: 0,
        }),
      );
    });
  }

  updatePanel(
    id: number,
    panelId: number,
    dto: UpdatePanelDto,
    actor: AuthUserPayload,
  ): Promise<EstimateRevisionView> {
    return this.edit(id, actor, async ({ manager, revision }) => {
      const panel = await panelOfRevision(manager, revision.id, panelId);
      if (dto.tag !== undefined) {
        const tag = requireText(dto.tag, 'Tag is required.');
        if (tag.toLowerCase() !== panel.tag.toLowerCase()) {
          await this.assertTagFree(manager, revision.id, tag);
        }
        panel.tag = tag;
      }
      if (dto.description !== undefined) {
        panel.description = trimToNull(dto.description);
      }
      if (dto.quantity !== undefined) panel.quantity = dto.quantity;
      await this.savePanel(manager.getRepository(EstimatePanel), panel);
    });
  }

  deletePanel(
    id: number,
    panelId: number,
    actor: AuthUserPayload,
  ): Promise<EstimateRevisionView> {
    return this.edit(id, actor, async ({ manager, revision }) => {
      const panel = await panelOfRevision(manager, revision.id, panelId);
      // Explicit, not left to the foreign keys' cascade: the lines go in this transaction.
      await manager.getRepository(EstimateBomLine).delete({ panelId });
      await manager.getRepository(EstimateCostLine).delete({ panelId });
      await manager.getRepository(EstimatePanel).delete({ id: panel.id });
    });
  }

  /**
   * Adds a material to a panel. The item's code, name, brand and unit are copied onto the line
   * now; the unit cost is the item's reference price (0 when it has none) until sales prices it.
   * A free-hand line (no `itemId`) keeps what the engineer typed, with no code, and costs 0.
   */
  addBomLine(
    id: number,
    panelId: number,
    dto: CreateBomLineDto,
    actor: AuthUserPayload,
  ): Promise<EstimateRevisionView> {
    return this.edit(id, actor, ({ manager, revision }) =>
      this.applyAdd(manager, revision, panelId, dto),
    );
  }

  updateBomLine(
    id: number,
    lineId: number,
    dto: UpdateBomLineDto,
    actor: AuthUserPayload,
  ): Promise<EstimateRevisionView> {
    return this.edit(id, actor, ({ manager, revision }) =>
      this.applyUpdate(manager, revision, lineId, dto),
    );
  }

  deleteBomLine(
    id: number,
    lineId: number,
    actor: AuthUserPayload,
  ): Promise<EstimateRevisionView> {
    return this.edit(id, actor, ({ manager, revision }) =>
      this.applyDelete(manager, revision, lineId),
    );
  }

  /**
   * Saves the draft of the whole revision at once: new quantities of panels, changes to saved
   * lines, deleted lines and new lines, across panels, in the one transaction of `edit`, so a bad
   * entry leaves every line and panel as it was. A `baseUpdatedAt` older than the revision means
   * someone else saved since the client loaded it, and answers 409 instead of overwriting.
   */
  async bulkSaveBomLines(
    id: number,
    dto: BulkBomLinesDto,
    actor: AuthUserPayload,
  ): Promise<EstimateRevisionView> {
    // A caller that skips the pipe (a spec, another service) may leave a list out.
    const update = dto.update ?? [];
    const create = dto.create ?? [];
    const remove = dto.delete ?? [];
    const panels = dto.panels ?? [];
    const changes =
      update.length + create.length + remove.length + panels.length;
    if (changes === 0 || changes > MAX_BULK_BOM_CHANGES) {
      throw new BadRequestException(
        `A save carries 1 to ${MAX_BULK_BOM_CHANGES} changes.`,
      );
    }
    const ids = update.map((line) => line.id);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('A line appears twice in one save.');
    }
    if (new Set(remove).size !== remove.length) {
      throw new BadRequestException('A line is deleted twice in one save.');
    }
    if (remove.some((lineId) => ids.includes(lineId))) {
      throw new BadRequestException(
        'A line cannot be changed and deleted in one save.',
      );
    }
    const panelIds = panels.map((panel) => panel.id);
    if (new Set(panelIds).size !== panelIds.length) {
      throw new BadRequestException('A panel appears twice in one save.');
    }
    return this.edit(id, actor, async ({ manager, revision }) => {
      if (dto.baseUpdatedAt.getTime() !== revision.updatedAt?.getTime()) {
        throw new ConflictException(
          'The estimate changed since you opened it; reload before saving.',
        );
      }
      for (const entry of panels) {
        const panel = await panelOfRevision(manager, revision.id, entry.id);
        panel.quantity = entry.quantity;
        await manager.getRepository(EstimatePanel).save(panel);
      }
      for (const line of update) {
        await this.applyUpdate(manager, revision, line.id, line, line.panelId);
      }
      for (const lineId of remove) {
        await this.applyDelete(manager, revision, lineId);
      }
      for (const line of create) {
        await this.applyAdd(manager, revision, line.panelId, line);
      }
    });
  }

  private async applyDelete(
    manager: EntityManager,
    revision: EstimateRevision,
    lineId: number,
  ): Promise<void> {
    const repo = manager.getRepository(EstimateBomLine);
    const line = await lineOfRevision(manager, revision.id, repo, lineId);
    await repo.delete({ id: line.id });
  }

  /**
   * Colors or clears cells of saved lines. A color is a note for the eye, so this takes the same
   * locks and refusals as an edit (an actor who may write, a draft, a request being estimated) but
   * recomputes nothing and leaves `updatedAt` alone: a stale figure is not rewritten here, and a
   * colleague holding unsaved changes is not sent a conflict by a color.
   */
  async saveCellColors(
    id: number,
    dto: CellColorsDto,
    actor: AuthUserPayload,
  ): Promise<EstimateRevisionView> {
    const cells = dto.changes.map(
      (change) => `${change.lineId}:${change.column}`,
    );
    if (new Set(cells).size !== cells.length) {
      throw new BadRequestException('A cell appears twice in one request.');
    }
    return this.dataSource.transaction(async (manager) => {
      const { revision } = await this.lockDraft(manager, id, actor);

      const lineIds = [...new Set(dto.changes.map((change) => change.lineId))];
      const panelIds = new Set(
        (
          await manager
            .getRepository(EstimatePanel)
            .find({ where: { revisionId: revision.id } })
        ).map((panel) => panel.id),
      );
      const repo = manager.getRepository(EstimateBomLine);
      const lines = new Map(
        (await repo.find({ where: { id: In(lineIds) } }))
          .filter((line) => panelIds.has(line.panelId))
          .map((line) => [line.id, line]),
      );
      if (lines.size !== lineIds.length) {
        throw new NotFoundException('Line not found');
      }

      for (const change of dto.changes) {
        const line = lines.get(change.lineId) as EstimateBomLine;
        const next = { ...(line.cellColors ?? {}) };
        if (change.color === null) delete next[change.column];
        else next[change.column] = change.color;
        line.cellColors = next;
      }
      for (const line of lines.values()) await repo.save(line);

      return presentRevision(await loadRevisionView(manager, revision), actor);
    });
  }

  private async applyAdd(
    manager: EntityManager,
    revision: EstimateRevision,
    panelId: number,
    dto: CreateBomLineDto,
  ): Promise<void> {
    const panel = await panelOfRevision(manager, revision.id, panelId);
    const copy =
      dto.itemId === undefined
        ? {
            itemId: null,
            itemCode: '',
            itemName: requireText(dto.itemName, 'Item name is required.'),
            itemBrand: trimToNull(dto.itemBrand),
            itemUnit: requireText(dto.itemUnit, 'Unit is required.'),
            unitCost: 0,
          }
        : await this.catalogCopy(manager, dto.itemId);
    const repo = manager.getRepository(EstimateBomLine);
    await repo.save(
      repo.create({
        panelId: panel.id,
        ...copy,
        quantity: dto.quantity,
        amount: 0,
        note: trimToNull(dto.note),
      }),
    );
  }

  /** `panelId`, when given, must be the panel the line sits in. */
  private async applyUpdate(
    manager: EntityManager,
    revision: EstimateRevision,
    lineId: number,
    dto: UpdateBomLineDto &
      Pick<
        BulkUpdateBomLineDto,
        'itemId' | 'itemName' | 'itemBrand' | 'itemUnit'
      >,
    panelId?: number,
  ): Promise<void> {
    const repo = manager.getRepository(EstimateBomLine);
    const line = await lineOfRevision(manager, revision.id, repo, lineId);
    if (panelId !== undefined && line.panelId !== panelId) {
      throw new NotFoundException('Line not found');
    }
    const reviewed = reviewedContent(line);
    await this.applyIdentity(manager, line, dto);
    if (dto.quantity !== undefined) line.quantity = dto.quantity;
    if (dto.note !== undefined) line.note = trimToNull(dto.note);
    // A mark vouches for these values only; sending them back unchanged keeps it.
    if (reviewedContent(line) !== reviewed) {
      line.reviewedBy = null;
      line.reviewedByName = null;
      line.reviewedAt = null;
    }
    await repo.save(line);
  }

  /**
   * Relinks the line to another catalog item (the copy and the price follow the new item, an AI
   * line counts as checked by the engineer) or edits the texts of a free line. The texts belong
   * to the catalog once the line has an item, so they are refused there and next to an `itemId`.
   */
  private async applyIdentity(
    manager: EntityManager,
    line: EstimateBomLine,
    dto: Pick<
      BulkUpdateBomLineDto,
      'itemId' | 'itemName' | 'itemBrand' | 'itemUnit'
    >,
  ): Promise<void> {
    const hasText =
      dto.itemName !== undefined ||
      dto.itemBrand !== undefined ||
      dto.itemUnit !== undefined;
    if (hasText && (dto.itemId !== undefined || line.itemId !== null)) {
      throw new BadRequestException(
        'Name, brand and unit can be edited on a free line only.',
      );
    }
    if (dto.itemId !== undefined) {
      if (dto.itemId === line.itemId) return;
      Object.assign(line, await this.catalogCopy(manager, dto.itemId));
      if (line.isAiGenerated) {
        line.isVerified = true;
        line.aiNote = null;
        line.aiConfidence = null;
      }
      return;
    }
    if (dto.itemName !== undefined) {
      line.itemName = requireText(dto.itemName, 'Item name is required.');
    }
    if (dto.itemUnit !== undefined) {
      line.itemUnit = requireText(dto.itemUnit, 'Unit is required.');
    }
    if (dto.itemBrand !== undefined) line.itemBrand = trimToNull(dto.itemBrand);
  }

  /** Locks the estimate for the actor and returns its latest revision, which must be an editable draft. */
  private async lockDraft(
    manager: EntityManager,
    estimateId: number,
    actor: AuthUserPayload,
  ): Promise<{ estimate: Estimate; revision: EstimateRevision }> {
    const { estimate, request } = await this.estimates.lockForWrite(
      manager,
      estimateId,
      actor,
    );
    const revision = await this.estimates.latestRevisionOf(manager, estimate);
    this.estimates.assertDraft(revision);
    this.estimates.assertRequestEstimatable(request, 'edited');
    return { estimate, revision };
  }

  /** Runs one edit on the locked draft, then recomputes and returns the revision. */
  private edit(
    estimateId: number,
    actor: AuthUserPayload,
    work: (context: DraftContext) => Promise<void>,
  ): Promise<EstimateRevisionView> {
    return this.dataSource.transaction(async (manager) => {
      const { estimate, revision } = await this.lockDraft(
        manager,
        estimateId,
        actor,
      );

      await work({ manager, revision });

      estimate.updatedBy = actor.userId;
      // Every edit moves the revision's `updatedAt`, even one that changes no total, so a stale
      // bulk save is caught; strictly increasing, since two edits can land in one millisecond.
      revision.updatedAt = new Date(
        Math.max(Date.now(), (revision.updatedAt?.getTime() ?? 0) + 1),
      );
      return presentRevision(
        await recalculateRevision(manager, revision, estimate),
        actor,
      );
    });
  }

  /** The columns a catalog line copies from its item, with the reference price as the cost. */
  private async catalogCopy(manager: EntityManager, itemId: number) {
    const item = await this.lockLiveItem(manager, itemId);
    return {
      itemId: item.id,
      itemCode: item.code,
      itemName: item.name,
      itemBrand: item.brand,
      itemUnit: item.unit,
      unitCost: item.referencePrice,
    };
  }

  /**
   * The catalog item, read on this transaction under a shared lock. A delete of the item takes
   * the row exclusively and re-checks references, so it waits for this line to commit and is
   * then refused, or it commits first and the item is gone here. The lock comes after the
   * estimate and request locks, and a delete holds this one alone, so the two cannot deadlock.
   */
  private async lockLiveItem(
    manager: EntityManager,
    itemId: number,
  ): Promise<LockedItem> {
    const rows: Array<{
      id: number;
      code: string;
      name: string;
      brand: string | null;
      unit: string;
      reference_price: string | number | null;
    }> = await manager.query(
      `SELECT id, code, name, brand, unit, reference_price
       FROM items WHERE id = $1 AND is_deleted = false FOR SHARE`,
      [itemId],
    );
    const row = rows[0];
    if (!row) {
      throw new NotFoundException('Item must be an active catalog item.');
    }
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      brand: row.brand,
      unit: row.unit,
      referencePrice:
        row.reference_price === null ? 0 : Number(row.reference_price),
    };
  }

  /** A tag taken by a concurrent write answers 409 like the pre-check does. */
  private async savePanel(
    repo: Repository<EstimatePanel>,
    panel: EstimatePanel,
  ): Promise<void> {
    try {
      await repo.save(panel);
    } catch (error: unknown) {
      throw (
        uniqueViolationConflict(error, [
          {
            matches: ['uq_sales_estimate_panels_tag'],
            message: `Panel tag ${panel.tag} is already used.`,
          },
        ]) ?? error
      );
    }
  }

  private async assertTagFree(
    manager: EntityManager,
    revisionId: number,
    tag: string,
  ): Promise<void> {
    const panels = await manager
      .getRepository(EstimatePanel)
      .find({ where: { revisionId } });
    const taken = panels.some(
      (panel) => panel.tag.toLowerCase() === tag.toLowerCase(),
    );
    if (taken) {
      throw new ConflictException(`Panel tag ${tag} is already used.`);
    }
  }
}
