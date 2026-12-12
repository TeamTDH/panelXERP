import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { DataScopeService } from '@shared/services/data-scope.service';

import { CrmGateway } from '@plugins/crm/_shared/gateways/crm-gateway';
import { recordRequestActivity } from '@plugins/sales/_shared/utils/request-activity.util';
import {
  createWithDocumentCode,
  yearlyDocumentCode,
} from '@plugins/sales/_shared/utils/sales-document-code.util';
import {
  requireText,
  trimToNull,
} from '@plugins/sales/_shared/utils/text.util';
import {
  ESTIMATE_CODE_PREFIX,
  ESTIMATE_CODE_UNIQUE_INDEX,
  ESTIMATE_TABLE,
} from '@plugins/sales/estimate/constants/estimate.constant';
import { EstimateBomLine } from '@plugins/sales/estimate/entities/estimate-bom-line.entity';
import { EstimateCostLine } from '@plugins/sales/estimate/entities/estimate-cost-line.entity';
import { EstimatePanel } from '@plugins/sales/estimate/entities/estimate-panel.entity';
import { EstimateRevision } from '@plugins/sales/estimate/entities/estimate-revision.entity';
import { Estimate } from '@plugins/sales/estimate/entities/estimate.entity';
import { EstimateRevisionStatus } from '@plugins/sales/estimate/enums/estimate-revision-status.enum';
import { LIVE_ITEMS_SQL } from '@plugins/sales/estimate/services/estimate-ai-writer.service';
import {
  loadRevisionTree,
  recalculateRevision,
  type RevisionTree,
} from '@plugins/sales/estimate/utils/estimate-revision.util';
import {
  REQUEST_CODE_PREFIX,
  REQUEST_CODE_UNIQUE_INDEX,
  REQUEST_TABLE,
} from '@plugins/sales/request/constants/request.constant';
import { CloneRequestDto } from '@plugins/sales/request/dto/clone-request.dto';
import { SalesRequest } from '@plugins/sales/request/entities/request.entity';
import { RequestStatus } from '@plugins/sales/request/enums/request-status.enum';
import {
  RequestService,
  type RequestDetail,
} from '@plugins/sales/request/services/request.service';

import type { AuthUserPayload } from '@kernel/core/auth/decorators/auth.decorators';
import type { EntityManager } from 'typeorm';

/**
 * Starts a request for another customer from an existing one. What the panels are made of is
 * copied; what belongs to the first deal (prices, margins, dates, files, review marks) is not.
 */
@Injectable()
export class RequestCloneService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly dataScope: DataScopeService,
    private readonly crm: CrmGateway,
    private readonly requests: RequestService,
  ) {}

  async clone(
    sourceId: number,
    dto: CloneRequestDto,
    actor: AuthUserPayload,
  ): Promise<RequestDetail> {
    const title = requireText(dto.title, 'Title is required.');

    const saved = await createWithDocumentCode(
      this.dataSource,
      {
        table: REQUEST_TABLE,
        prefix: REQUEST_CODE_PREFIX,
        // The estimate code is read in the same transaction, so a race on either reruns it all.
        codeUniqueIndex: [
          REQUEST_CODE_UNIQUE_INDEX,
          ESTIMATE_CODE_UNIQUE_INDEX,
        ],
        exhaustedMessage: 'Could not allocate a code, please try again.',
      },
      async (manager, code) => {
        // Lock order: customer, then estimate, then request, as the owner change and the
        // estimate writes take them.
        const ownerId = await this.crm.lockCustomerOwner(
          manager,
          dto.customerId,
        );
        this.dataScope.assertVisible(
          actor,
          ownerId === null ? null : { salesOwnerId: ownerId },
          'Customer',
        );
        const estimates = manager.getRepository(Estimate);
        const estimateOfSource = { requestId: sourceId, isDeleted: false };
        const lockedEstimate = await estimates.findOne({
          where: estimateOfSource,
          lock: { mode: 'pessimistic_read' },
        });
        const source = this.dataScope.assertVisible(
          actor,
          await manager.getRepository(SalesRequest).findOne({
            where: { id: sourceId, isDeleted: false },
            lock: { mode: 'pessimistic_read' },
          }),
          'Request',
        );
        // The first estimate may have been created while the request lock was awaited. Read it
        // unlocked: locking it now reverses the lock order, and writers need the request anyway.
        const sourceEstimate =
          lockedEstimate ??
          (await estimates.findOne({ where: estimateOfSource }));

        const repo = manager.getRepository(SalesRequest);
        const request = await repo.save(
          repo.create({
            code,
            customerId: dto.customerId,
            title,
            // Assigning needs requirements or an attachment, and no attachment is copied.
            technicalRequirements:
              trimToNull(source.technicalRequirements) ??
              `Nhân bản từ ${source.code}`,
            salesOwnerId: ownerId as number,
            status: RequestStatus.DRAFT,
            createdBy: actor.userId,
            isDeleted: false,
          }),
        );
        await recordRequestActivity(manager, {
          requestId: request.id,
          action: 'created',
          actorId: actor.userId,
          toStatus: RequestStatus.DRAFT,
          note: source.code,
        });
        if (sourceEstimate) {
          await this.copyEstimate(manager, sourceEstimate, request.id, actor);
        }
        return request;
      },
    );

    return this.requests.findOne(saved.id, actor);
  }

  /** The latest revision, draft or not, becomes revision 1 of a new draft estimate. */
  private async copyEstimate(
    manager: EntityManager,
    source: Estimate,
    requestId: number,
    actor: AuthUserPayload,
  ): Promise<void> {
    const from = await manager.getRepository(EstimateRevision).findOneOrFail({
      where: { estimateId: source.id, revision: source.latestRevision },
    });
    const tree = await loadRevisionTree(manager, from.id);

    const code = await yearlyDocumentCode({
      manager,
      table: ESTIMATE_TABLE,
      prefix: ESTIMATE_CODE_PREFIX,
      now: new Date(),
    });
    const estimateRepo = manager.getRepository(Estimate);
    const estimate = await estimateRepo.save(
      estimateRepo.create({
        code,
        requestId,
        status: EstimateRevisionStatus.DRAFT,
        latestRevision: 1,
        total: 0,
        createdBy: actor.userId,
        isDeleted: false,
      }),
    );
    const revisionRepo = manager.getRepository(EstimateRevision);
    const revision = await revisionRepo.save(
      revisionRepo.create({
        estimateId: estimate.id,
        revision: 1,
        status: EstimateRevisionStatus.DRAFT,
        total: 0,
        createdBy: actor.userId,
      }),
    );

    await this.copyPanels(manager, tree, revision.id);
    await recalculateRevision(manager, revision, estimate);
    await recordRequestActivity(manager, {
      requestId,
      action: 'estimate_created',
      actorId: actor.userId,
      note: code,
    });
  }

  private async copyPanels(
    manager: EntityManager,
    tree: RevisionTree,
    revisionId: number,
  ): Promise<void> {
    const prices = await this.catalogPrices(manager, tree);
    const panelRepo = manager.getRepository(EstimatePanel);
    const bomRepo = manager.getRepository(EstimateBomLine);
    const costRepo = manager.getRepository(EstimateCostLine);

    for (const { panel, bomLines, costLines } of tree.panels) {
      const copy = await panelRepo.save(
        panelRepo.create({
          revisionId,
          tag: panel.tag,
          description: panel.description ?? null,
          quantity: panel.quantity,
          // A later AI prefill may overwrite a draft made of its own panels only.
          isAiGenerated: false,
          aiNote: panel.aiNote ?? null,
        }),
      );
      for (const line of bomLines) {
        const price = line.itemId ? prices.get(line.itemId) : undefined;
        await bomRepo.save(
          bomRepo.create({
            panelId: copy.id,
            itemId: line.itemId,
            itemCode: line.itemCode,
            itemName: line.itemName,
            itemBrand: line.itemBrand ?? null,
            itemUnit: line.itemUnit,
            quantity: line.quantity,
            // A price per another unit would multiply the old quantity into a wrong amount.
            unitCost: price?.unit === line.itemUnit ? price.unitCost : 0,
            note: line.note ?? null,
            isAiGenerated: line.isAiGenerated,
            aiConfidence: line.aiConfidence ?? null,
            aiNote: line.aiNote ?? null,
            isVerified: line.isVerified,
            cellColors: {},
          }),
        );
      }
      for (const line of costLines) {
        await costRepo.save(
          costRepo.create({
            panelId: copy.id,
            category: line.category,
            description: line.description ?? null,
            amount: line.amount,
          }),
        );
      }
    }
  }

  /** Reference price and unit of the lines' catalog rows that are still alive. */
  private async catalogPrices(
    manager: EntityManager,
    tree: RevisionTree,
  ): Promise<Map<number, { unit: string; unitCost: number }>> {
    const ids = tree.panels.flatMap(({ bomLines }) =>
      bomLines.flatMap((line) => (line.itemId ? [line.itemId] : [])),
    );
    const rows: Array<{
      id: number;
      unit: string;
      reference_price: string | null;
    }> = await manager.query(LIVE_ITEMS_SQL, [[...new Set(ids)]]);
    return new Map(
      rows.map((row) => [
        row.id,
        { unit: row.unit, unitCost: Number(row.reference_price ?? 0) },
      ]),
    );
  }
}
