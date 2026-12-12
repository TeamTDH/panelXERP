import { ConflictException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { SalesUserLookup } from '@plugins/sales/_shared/services/sales-user-lookup.service';
import { LineReviewDto } from '@plugins/sales/estimate/dto/line-review.dto';
import { EstimateBomLine } from '@plugins/sales/estimate/entities/estimate-bom-line.entity';
import { EstimateService } from '@plugins/sales/estimate/services/estimate.service';
import { presentRevision } from '@plugins/sales/estimate/utils/estimate-price-visibility.util';
import {
  lineOfRevision,
  loadRevisionView,
  type EstimateRevisionView,
} from '@plugins/sales/estimate/utils/estimate-revision.util';

import type { AuthUserPayload } from '@kernel/core/auth/decorators/auth.decorators';

/**
 * The "reviewed" mark of a BOM line: who looked at it, and when. It takes the same locks and
 * refuses the same actors as an edit, but it also applies to a submitted revision, recomputes
 * nothing and leaves `updatedAt` alone, so a colleague holding unsaved changes is not sent a
 * conflict by a mark. Only the latest revision is reachable, which is never a superseded one.
 */
@Injectable()
export class EstimateReviewService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly estimates: EstimateService,
    private readonly users: SalesUserLookup,
  ) {}

  setReview(
    estimateId: number,
    lineId: number,
    dto: LineReviewDto,
    actor: AuthUserPayload,
  ): Promise<EstimateRevisionView> {
    return this.dataSource.transaction(async (manager) => {
      const { estimate, request } = await this.estimates.lockForWrite(
        manager,
        estimateId,
        actor,
      );
      const revision = await this.estimates.latestRevisionOf(manager, estimate);
      this.estimates.assertRequestEstimatable(request, 'reviewed');
      // Nobody may vouch for figures they have not seen.
      if (dto.baseUpdatedAt.getTime() !== revision.updatedAt?.getTime()) {
        throw new ConflictException(
          'The estimate changed since you opened it; reload before reviewing.',
        );
      }

      const repo = manager.getRepository(EstimateBomLine);
      const line = await lineOfRevision(manager, revision.id, repo, lineId);
      if (!dto.reviewed) {
        line.reviewedBy = null;
        line.reviewedByName = null;
        line.reviewedAt = null;
        await repo.save(line);
      } else if (!line.reviewedAt) {
        const names = await this.users.namesOf([actor.userId]);
        line.reviewedBy = actor.userId;
        line.reviewedByName = names.get(actor.userId) ?? null;
        line.reviewedAt = new Date();
        await repo.save(line);
      }

      return presentRevision(await loadRevisionView(manager, revision), actor);
    });
  }
}
