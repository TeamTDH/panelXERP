"use client";

import { useTranslations } from "next-intl";
import React, { useEffect, useRef, useState } from "react";

import { useAuth } from "@/kernel/core/auth/AuthContext";
import { ConfirmDialog } from "@/kernel/core/components/ui/ConfirmDialog";
import { DetailField } from "@/kernel/core/components/ui/DetailField";
import { DetailFieldGrid } from "@/kernel/core/components/ui/DetailFieldGrid";
import { DetailPageLayout } from "@/kernel/core/components/ui/DetailPageLayout";
import {
  DETAIL_ACTION_ROW_CLASS,
  DetailPanelActionButton,
} from "@/kernel/core/components/ui/DetailPanelActionButton";
import { DetailSection } from "@/kernel/core/components/ui/DetailSection";
import { EmptyState } from "@/kernel/core/components/ui/EmptyState";
import { LoadingState } from "@/kernel/core/components/ui/LoadingState";
import { SegmentedTabs } from "@/kernel/core/components/ui/SegmentedTabs";
import { useEntityIdParam } from "@/kernel/core/hooks/useEntityIdParam";
import { isNotFoundError } from "@/kernel/core/lib/api-error-mapping";
import {
  formatCurrency,
  formatIsoDateTime,
} from "@/kernel/core/lib/formatters";
import { Link } from "@/kernel/i18n/navigation";

import { ItemPermission } from "@plugins/catalog/item/permissions/item-permission.keys";
import { estimatePageRoutes } from "@plugins/sales/estimate/constants";
import { estimateFeature } from "@plugins/sales/estimate/estimate.feature";
import {
  useEstimate,
  usePriceEstimate,
  useReviseEstimate,
  useSubmitEstimate,
} from "@plugins/sales/estimate/hooks/api/useEstimate";
import { useEstimateEditor } from "@plugins/sales/estimate/hooks/useEstimateEditor";
import { EstimatePermission } from "@plugins/sales/estimate/permissions/estimate-permission.keys";
import { isEstimateWriter } from "@plugins/sales/estimate/utils/estimate-writer";
import { requestPageRoutes } from "@plugins/sales/request/constants";

import { BomSaveBar } from "./BomSaveBar";
import { DraftRestoreBar } from "./DraftRestoreBar";
import { EstimateEditor } from "./EstimateEditor";
import { EstimateLayoutPreview } from "./EstimateLayoutPreview";
import { EstimateStatusBadge } from "./EstimateStatusBadge";
import {
  EstimateTabBar,
  type TabCloseActions,
  type TabCloseInfo,
} from "./EstimateTabBar";
import { PricingSaveBar } from "./PricingSaveBar";

/** Request states in which an estimate may still be edited, submitted or revised. */
const REVISABLE_REQUEST_STATUSES = ["estimating", "estimated"];

type EstimateDetail = NonNullable<ReturnType<typeof useEstimate>["data"]>;

/** The breadcrumb and header the loading, missing and loaded views share. */
function useDetailChrome() {
  const t = useTranslations("estimate");
  const icon = estimateFeature.items[0]?.icon ?? "calculator";
  return {
    icon,
    listCrumb: { label: t("title"), href: estimatePageRoutes.list, icon },
    pageHeader: { pageTitle: t("title"), pageDescription: t("description") },
  };
}

/**
 * Loads the estimate. The part that holds the draft is a child with a `key` of estimate and
 * revision, so another estimate or revision starts with its own draft and the old one is stored
 * on the way out.
 */
export function EstimateDetailPage() {
  const t = useTranslations("estimate");
  const estimateId = useEntityIdParam();
  const { icon, listCrumb, pageHeader } = useDetailChrome();

  /** Pinning an older revision belongs to one estimate: another tab starts on the latest. */
  const [pin, setPin] = useState<
    { id: number; revision: number } | undefined
  >();
  /** `undefined` follows the latest revision; a number pins an older one. */
  const pinnedRevision = pin?.id === estimateId ? pin?.revision : undefined;
  // What the tab bar needs from the body to ask "Save and close": its Save and its draft.
  const [closeInfo, setCloseInfo] = useState<TabCloseInfo | null>(null);
  const closeActions = useRef<TabCloseActions | null>(null);

  const estimateQuery = useEstimate(estimateId, pinnedRevision);

  const estimate = estimateQuery.data;
  const isMissing =
    !estimateId ||
    isNotFoundError(estimateQuery.error) ||
    (!estimateQuery.isLoading && !estimateQuery.isError && !estimate);

  const fallback = (() => {
    if (estimateId && estimateQuery.isLoading) {
      return <LoadingState variant="list" />;
    }
    if (isMissing) {
      return (
        <EmptyState
          bordered={false}
          icon={icon}
          message={t("detailNotFound")}
        />
      );
    }
    if (estimateQuery.isError || !estimate) {
      return (
        <EmptyState
          bordered={false}
          icon="alert"
          message={t("toast.systemError")}
        />
      );
    }
    return null;
  })();

  let tabStatus: "loading" | "missing" | "ready" = "loading";
  if (estimate) tabStatus = "ready";
  else if (isMissing) tabStatus = "missing";

  // Outside the keyed body, so the row of tabs and its close question outlive a tab switch.
  const tabBar = (
    <EstimateTabBar
      estimateId={estimateId ?? null}
      code={estimate?.code}
      latestRevision={estimate?.latestRevision}
      status={tabStatus}
      closeInfo={closeInfo}
      actionsRef={closeActions}
    />
  );

  if (fallback || !estimate) {
    return (
      <>
        {tabBar}
        <DetailPageLayout
          {...pageHeader}
          breadcrumbs={[listCrumb, { label: t("detailTitle") }]}
          title={t("detailTitle")}
        >
          {fallback}
        </DetailPageLayout>
      </>
    );
  }

  return (
    <>
      {tabBar}
      <EstimateDetailBody
        key={`${estimate.id}-${estimate.current.revision}`}
        estimate={estimate}
        pinnedRevision={pinnedRevision}
        onPinRevision={(revision) =>
          setPin(
            revision === undefined ? undefined : { id: estimate.id, revision },
          )
        }
        onCloseInfo={setCloseInfo}
        closeActionsRef={closeActions}
      />
    </>
  );
}

interface EstimateDetailBodyProps {
  estimate: EstimateDetail;
  pinnedRevision: number | undefined;
  onPinRevision: (revision: number | undefined) => void;
  onCloseInfo: (info: TabCloseInfo | null) => void;
  closeActionsRef: React.RefObject<TabCloseActions | null>;
}

function EstimateDetailBody({
  estimate,
  pinnedRevision,
  onPinRevision,
  onCloseInfo,
  closeActionsRef,
}: EstimateDetailBodyProps) {
  const t = useTranslations("estimate");
  const tCommon = useTranslations("common");
  const { can, user } = useAuth();
  const { listCrumb, pageHeader } = useDetailChrome();
  const [confirm, setConfirm] = useState<"submit" | "revise" | "price" | null>(
    null,
  );

  const submit = useSubmitEstimate();
  const revise = useReviseEstimate();
  const price = usePriceEstimate();

  const revision = estimate.current;
  const unverifiedAiCount = revision.unverifiedAiCount ?? 0;
  const isLatest = revision.revision === estimate.latestRevision;
  const isDraft = revision.status === "draft";
  // Only the assigned engineer and an engineering lead write an estimate, and only while the
  // request is still being estimated; the permission alone (a director's, say) is not enough.
  const isWriter = isEstimateWriter(user, estimate.request.assignedEngineerId);
  const writable =
    isWriter && REVISABLE_REQUEST_STATUSES.includes(estimate.request.status);
  const editable =
    can(EstimatePermission.update) && isDraft && isLatest && writable;

  const complete =
    revision.panels.length > 0 &&
    revision.panels.every((panel) => panel.bomLines.length > 0);
  // Marking a line reviewed also applies to a submitted revision, unlike editing it.
  const canReview =
    can(EstimatePermission.update) &&
    (isDraft || revision.status === "submitted") &&
    isLatest &&
    writable;
  const canSubmit =
    can(EstimatePermission.submit) && isDraft && isLatest && writable;
  const canRevise =
    can(EstimatePermission.create) &&
    revision.status === "submitted" &&
    isLatest &&
    writable;

  // Sales prices the latest submitted revision while the request still waits at "estimated".
  const isSubmitted = revision.status === "submitted";
  const pricing =
    can(EstimatePermission.price) &&
    isSubmitted &&
    isLatest &&
    revision.pricedAt == null &&
    estimate.request.status === "estimated";

  // The draft is kept per user, estimate and real revision number (not "latest"). Prices follow
  // the permission to see or set them, as in the grid.
  const editor = useEstimateEditor(estimate.id, pinnedRevision, {
    userId: user?.id,
    revision: revision.revision,
    baseUpdatedAt: revision.updatedAt ?? null,
    canSeePrices:
      can(ItemPermission.referencePriceRead) || can(EstimatePermission.price),
    canEdit: editable || pricing,
  });
  // Tell the tab bar what closing this estimate's tab would lose and what it can do about it.
  const stale = editor.pendingRestore?.stale ?? false;
  const pending = editor.pendingRestore !== null;
  const { hasSave } = editor;
  useEffect(() => {
    onCloseInfo({ estimateId: estimate.id, canSave: hasSave, pending, stale });
    return () => onCloseInfo(null);
  }, [onCloseInfo, estimate.id, hasSave, pending, stale]);
  useEffect(() => {
    closeActionsRef.current = {
      save: editor.saveCurrent,
      discard: editor.discardAll,
    };
    return () => {
      closeActionsRef.current = null;
    };
  });
  const unsavedBlocker = editor.unsaved ? t("submitBlocked.unsaved") : null;
  const submitBlocker = complete
    ? unsavedBlocker
    : t("submitBlocked.incomplete");

  const pinRevision = (key: string) => {
    const next = Number(key);
    onPinRevision(next === estimate.latestRevision ? undefined : next);
  };

  return (
    <>
      <DetailPageLayout
        {...pageHeader}
        breadcrumbs={[listCrumb, { label: estimate.code }]}
        title={estimate.code}
        subtitle={estimate.request.title}
        actions={
          <div className={DETAIL_ACTION_ROW_CLASS}>
            {canSubmit ? (
              <DetailPanelActionButton
                variant="primary"
                icon="check"
                label={t("submit")}
                disabled={submitBlocker !== null || submit.isPending}
                title={submitBlocker ?? undefined}
                onClick={() => setConfirm("submit")}
              />
            ) : null}
            {pricing ? (
              <DetailPanelActionButton
                variant="primary"
                icon="check"
                label={t("pricing.complete")}
                disabled={editor.unsaved || price.isPending}
                title={editor.unsaved ? t("pricing.blocked") : undefined}
                onClick={() => setConfirm("price")}
              />
            ) : null}
            {canRevise ? (
              <DetailPanelActionButton
                icon="copy"
                label={t("revise")}
                disabled={revise.isPending}
                onClick={() => setConfirm("revise")}
              />
            ) : null}
          </div>
        }
      >
        <DetailSection title={t("infoBasic")}>
          <DetailFieldGrid columns={2}>
            <DetailField
              label={t("code")}
              valueClassName="font-mono font-semibold"
            >
              {estimate.code}
            </DetailField>
            <DetailField label={t("revision")}>
              <span className="inline-flex items-center gap-2">
                {`#${revision.revision}`}
                {/* Only the latest revision can be priced; an older one shows its plain status. */}
                <EstimateStatusBadge
                  status={revision.status}
                  pricedAt={isLatest ? (revision.pricedAt ?? null) : undefined}
                />
              </span>
            </DetailField>
            <DetailField label={t("request")}>
              <Link
                href={requestPageRoutes.detail(estimate.request.id)}
                className="font-semibold text-info-text underline hover:text-brand"
              >
                {`${estimate.request.code} — ${estimate.request.title}`}
              </Link>
            </DetailField>
            <DetailField label={t("customer")}>
              {estimate.request.customerName || t("emptyValue")}
            </DetailField>
            <DetailField label={t("assignedEngineer")}>
              {estimate.request.assignedEngineerName || t("emptyValue")}
            </DetailField>
            <DetailField label={t("salesOwner")}>
              {estimate.request.salesOwnerName || t("emptyValue")}
            </DetailField>
            {can(ItemPermission.referencePriceRead) ? (
              <DetailField label={t("total")}>
                <span className="font-semibold tabular-nums">
                  {formatCurrency(revision.total)}
                </span>
              </DetailField>
            ) : null}
            {revision.submittedAt ? (
              <DetailField label={t("submittedAt")}>
                {formatIsoDateTime(revision.submittedAt)}
              </DetailField>
            ) : null}
          </DetailFieldGrid>
          {estimate.revisions.length > 1 ? (
            <div className="mt-3">
              <SegmentedTabs
                aria-label={t("revisions")}
                activeKey={String(revision.revision)}
                onChange={pinRevision}
                items={estimate.revisions.map((entry) => ({
                  key: String(entry.revision),
                  label: `#${entry.revision} · ${t(`statuses.${entry.status}`)}`,
                }))}
              />
            </div>
          ) : null}
          {!isLatest ? (
            <p className="mt-2 text-sm text-text-secondary">
              {t("olderRevision")}
            </p>
          ) : null}
          {isLatest && !editable && isDraft ? (
            <p className="mt-2 text-sm text-text-secondary">
              {t("readOnlyNoRights")}
            </p>
          ) : null}
          {isSubmitted ? (
            <p className="mt-2 text-sm text-text-secondary">
              {pricing ? t("pricing.hint") : t("readOnlySubmitted")}
            </p>
          ) : null}
          {canSubmit && submitBlocker ? (
            <p className="mt-2 text-sm text-warning-text">{submitBlocker}</p>
          ) : null}
        </DetailSection>

        {editor.pendingRestore ? (
          <DraftRestoreBar
            pending={editor.pendingRestore}
            onRestore={editor.restore}
            onDiscard={editor.discard}
          />
        ) : null}

        {editable ? (
          <BomSaveBar
            editor={editor}
            revision={revision}
            estimateId={estimate.id}
          />
        ) : null}

        {pricing ? (
          <PricingSaveBar
            editor={editor}
            revision={revision}
            estimateId={estimate.id}
          />
        ) : null}

        <EstimateEditor
          key={`${estimate.id}-${revision.revision}`}
          revision={revision}
          editor={editor}
          editable={editable}
          pricing={pricing}
          canReview={canReview}
        />

        {isLatest ? (
          <EstimateLayoutPreview
            estimateId={estimate.id}
            panels={revision.panels}
          />
        ) : null}
      </DetailPageLayout>

      <ConfirmDialog
        open={confirm === "submit"}
        variant="default"
        icon="check"
        title={t("confirmSubmitTitle", { code: estimate.code })}
        description={t("confirmSubmitDescription")}
        confirmLabel={
          unverifiedAiCount > 0 ? t("review.submitAnyway") : t("submit")
        }
        cancelLabel={tCommon("cancel")}
        pending={submit.isPending}
        onCancel={() => setConfirm(null)}
        onConfirm={() =>
          submit.mutate(estimate.id, {
            onSettled: () => setConfirm(null),
          })
        }
      >
        {/* A warning only: unverified AI lines never block the submit. */}
        {unverifiedAiCount > 0 ? (
          <p className="rounded-md bg-warning-bg p-3 text-sm text-warning-text">
            {t("review.unverifiedWarning", { count: unverifiedAiCount })}
          </p>
        ) : null}
      </ConfirmDialog>
      <ConfirmDialog
        open={confirm === "price"}
        variant="default"
        icon="check"
        title={t("pricing.confirmTitle", { code: estimate.code })}
        description={t("pricing.confirmDescription")}
        confirmLabel={t("pricing.complete")}
        cancelLabel={tCommon("cancel")}
        pending={price.isPending}
        onCancel={() => setConfirm(null)}
        onConfirm={() =>
          price.mutate(estimate.id, {
            onSettled: () => setConfirm(null),
          })
        }
      />
      <ConfirmDialog
        open={confirm === "revise"}
        variant="default"
        icon="copy"
        title={t("confirmReviseTitle", { code: estimate.code })}
        description={t("confirmReviseDescription")}
        confirmLabel={t("revise")}
        cancelLabel={tCommon("cancel")}
        pending={revise.isPending}
        onCancel={() => setConfirm(null)}
        onConfirm={() =>
          revise.mutate(estimate.id, {
            onSuccess: () => onPinRevision(undefined),
            onSettled: () => setConfirm(null),
          })
        }
      />
    </>
  );
}

export default EstimateDetailPage;
