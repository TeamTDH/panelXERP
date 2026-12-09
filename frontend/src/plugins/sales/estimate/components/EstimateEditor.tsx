"use client";

import { useTranslations } from "next-intl";
import React, { useState } from "react";

import { useAuth } from "@/kernel/core/auth/AuthContext";
import { ConfirmDialog } from "@/kernel/core/components/ui/ConfirmDialog";
import { DetailSection } from "@/kernel/core/components/ui/DetailSection";
import { EmptyState } from "@/kernel/core/components/ui/EmptyState";
import { Icon } from "@/kernel/core/components/ui/Icon";
import { NumberInput } from "@/kernel/core/components/ui/NumberInput";
import { Tabs } from "@/kernel/core/components/ui/Tabs";
import { formatCurrency, formatNumber } from "@/kernel/core/lib/formatters";

import { ItemPermission } from "@plugins/catalog/item/permissions/item-permission.keys";
import { ESTIMATE_PANEL_QUANTITY_MAX } from "@plugins/sales/estimate/constants";
import {
  draftKey,
  newLineIds,
  panelFigures,
  parseDraft,
} from "@plugins/sales/estimate/utils/estimate-drafts";
import {
  computePanelTotals,
  computeRevisionTotal,
} from "@plugins/sales/estimate/utils/estimate-totals";

import { EstimateBomGrid } from "./EstimateBomGrid";
import { EstimateCostLines } from "./EstimateCostLines";
import { EstimateFlatTable } from "./EstimateFlatTable";
import { EstimatePanelModal } from "./EstimatePanelModal";

import type { EstimateEditor as EstimateEditorState } from "@plugins/sales/estimate/hooks/useEstimateEditor";
import type {
  EstimatePanel,
  EstimateRevision,
} from "@plugins/sales/estimate/types";
import type { ColumnFilters } from "@plugins/sales/estimate/utils/grid-filter";

/** One shared empty value, so a panel with no filter does not hand the grid a new object each render. */
const NO_FILTERS: ColumnFilters = {};

interface EstimateEditorProps {
  revision: EstimateRevision;
  editor: EstimateEditorState;
  /** False for a submitted or superseded revision, or a reader without edit rights. */
  editable: boolean;
  /** True while sales prices the submitted revision: unit costs and cost lines are live. */
  pricing: boolean;
}

/**
 * Panels as tabs, each with its materials and cost lines, and the totals underneath. Every
 * figure shown is computed here from the stored values plus whatever is typed and not saved;
 * the server's own totals replace them the moment a change is saved.
 */
export function EstimateEditor({
  revision,
  editor,
  editable,
  pricing,
}: EstimateEditorProps) {
  const t = useTranslations("estimate");
  const tCommon = useTranslations("common");
  const { can } = useAuth();
  const canSeePrice = can(ItemPermission.referencePriceRead);
  const { drafts, setDraft, edits, failedKeys, discardDrafts } = editor;

  const [chosenPanelId, setChosenPanelId] = useState<number | null>(null);
  const [panelModal, setPanelModal] = useState<"add" | "edit" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // The flat view lists every panel's materials read-only, with one set of filters of its own.
  const [flat, setFlat] = useState(false);
  const [flatFilters, setFlatFilters] = useState<ColumnFilters>(NO_FILTERS);
  // Column filters per panel live here, so they outlast the grid a change of tab unmounts.
  const [filtersByPanel, setFiltersByPanel] = useState<
    Record<number, ColumnFilters>
  >({});

  const panels = revision.panels;
  const unverifiedAiCount = revision.unverifiedAiCount ?? 0;
  // A panel that vanished (deleted, or a revision switched) falls back to the first one.
  const panel =
    panels.find((entry) => entry.id === chosenPanelId) ?? panels[0] ?? null;

  // Without `reference_price:read` the response carries no money, so nothing is computed.
  const liveTotals = canSeePrice
    ? panels.map((entry) => computePanelTotals(panelFigures(entry, drafts)))
    : [];
  const revisionTotal = canSeePrice
    ? computeRevisionTotal(panels.map((entry) => panelFigures(entry, drafts)))
    : 0;

  const activeTotals = panel
    ? (liveTotals[panels.indexOf(panel)] ?? null)
    : null;
  const quantityField = panel
    ? ({ kind: "panel", id: panel.id, field: "quantity" } as const)
    : null;
  const typedQuantity = quantityField
    ? drafts[draftKey(quantityField)]
    : undefined;
  // A wrong quantity stays in the draft (Save refuses it), so the field has to show it.
  const quantityInvalid =
    quantityField !== null &&
    (failedKeys.has(draftKey(quantityField)) ||
      (typedQuantity !== undefined &&
        parseDraft(typedQuantity, { positive: true, integer: true }) === null));

  /** Drops the drafts of `target`: its quantity only, or with its lines too once it is gone. */
  const dropPanelDrafts = (target: EstimatePanel, withLines: boolean) => {
    const own = [`panel:${target.id}:quantity`];
    if (withLines) {
      for (const line of target.bomLines) {
        own.push(`del:${line.id}`);
        for (const field of ["quantity", "note", "unitCost"]) {
          own.push(`bom:${line.id}:${field}`);
        }
      }
      for (const cost of target.costLines ?? []) {
        own.push(`cost:${cost.id}:amount`);
      }
      for (const id of newLineIds(drafts, target.id)) {
        own.push(
          ...Object.keys(drafts).filter((key) => key.startsWith(`new:${id}:`)),
        );
      }
    }
    // Not filtered by `drafts`: those are the values of the render that opened the dialog.
    discardDrafts(own);
  };

  return (
    <>
      <DetailSection
        title={t("panels")}
        action={
          editable ? (
            <button
              type="button"
              className="inline-flex cursor-pointer items-center gap-1 text-sm font-semibold text-brand"
              onClick={() => setPanelModal("add")}
            >
              <Icon name="plus" size={14} />
              {t("panel.add")}
            </button>
          ) : null
        }
      >
        {panel && quantityField ? (
          <div className="flex flex-col gap-4">
            <div
              role="group"
              aria-label={t("bom.flat.view")}
              className="flex gap-2 text-sm"
            >
              {([false, true] as const).map((showFlat) => (
                <button
                  key={String(showFlat)}
                  type="button"
                  aria-pressed={flat === showFlat}
                  className={`cursor-pointer rounded-md border px-3 py-1 ${flat === showFlat ? "border-brand font-semibold text-brand" : "border-border-secondary text-text-secondary"}`}
                  onClick={() => setFlat(showFlat)}
                >
                  {showFlat ? t("bom.flat.all") : t("bom.flat.byPanel")}
                </button>
              ))}
            </div>
            {flat ? (
              <EstimateFlatTable
                panels={panels}
                drafts={drafts}
                filters={flatFilters}
                onFiltersChange={setFlatFilters}
              />
            ) : (
              <>
                <Tabs
                  aria-label={t("panels")}
                  activeKey={String(panel.id)}
                  onChange={(key) => setChosenPanelId(Number(key))}
                  items={panels.map((entry) => ({
                    key: String(entry.id),
                    label: entry.tag,
                    count: entry.bomLines.length,
                  }))}
                />

                <div className="flex flex-wrap items-end gap-6 rounded-lg border border-border-secondary p-3">
                  <div className="min-w-48 flex-1">
                    <div className="text-xs font-semibold uppercase text-text-tertiary">
                      {t("panel.description")}
                    </div>
                    <div className="text-sm text-text-primary">
                      {panel.description || t("emptyValue")}
                    </div>
                    {panel.isAiGenerated ? (
                      <div className="mt-1 flex items-start gap-1.5">
                        <span className="rounded bg-info-bg px-1.5 py-0.5 text-[10px] font-bold uppercase text-info-text">
                          {t("review.ai")}
                        </span>
                        {panel.aiNote ? (
                          <span className="text-xs text-text-secondary">
                            {panel.aiNote}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                  <div>
                    <div className="text-xs font-semibold uppercase text-text-tertiary">
                      {t("panel.quantity")}
                    </div>
                    {editable ? (
                      <NumberInput
                        aria-label={t("panel.quantityOf", { tag: panel.tag })}
                        className="w-24 text-right"
                        value={
                          drafts[draftKey(quantityField)] ?? panel.quantity
                        }
                        decimalScale={0}
                        allowNegative={false}
                        max={ESTIMATE_PANEL_QUANTITY_MAX}
                        onChange={(event) =>
                          setDraft(quantityField, event.target.value)
                        }
                        aria-invalid={quantityInvalid || undefined}
                      />
                    ) : (
                      <div className="text-sm font-semibold">
                        {panel.quantity}
                      </div>
                    )}
                  </div>
                  {activeTotals ? (
                    <>
                      <div className="text-right">
                        <div className="text-xs font-semibold uppercase text-text-tertiary">
                          {t("panel.unitCost")}
                        </div>
                        <div
                          className="text-sm font-semibold tabular-nums"
                          data-testid="panel-unit-cost"
                        >
                          {formatCurrency(activeTotals.unitCost)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs font-semibold uppercase text-text-tertiary">
                          {t("panel.total")}
                        </div>
                        <div
                          className="text-sm font-bold tabular-nums"
                          data-testid="panel-total"
                        >
                          {formatCurrency(activeTotals.total)}
                        </div>
                      </div>
                    </>
                  ) : null}
                  {editable ? (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className="cursor-pointer text-text-secondary"
                        aria-label={t("panel.edit")}
                        title={t("panel.edit")}
                        onClick={() => setPanelModal("edit")}
                      >
                        <Icon name="edit" size={18} />
                      </button>
                      <button
                        type="button"
                        className="cursor-pointer text-danger-text"
                        aria-label={t("panel.remove")}
                        title={t("panel.remove")}
                        onClick={() => setConfirmDelete(true)}
                      >
                        <Icon name="trash" size={18} />
                      </button>
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h5 className="text-sm font-semibold text-brand">
                      {t("bom.title")}
                    </h5>
                    {editable && unverifiedAiCount > 0 ? (
                      <button
                        type="button"
                        className="inline-flex cursor-pointer items-center gap-1 text-sm font-semibold text-brand"
                        // Like the per-line verify: it refetches the revision under the drafts.
                        disabled={edits.verifyAll.isPending || editor.dirty}
                        title={
                          editor.dirty ? t("bom.lockedByDraft") : undefined
                        }
                        onClick={() => edits.verifyAll.mutate()}
                      >
                        <Icon name="check" size={14} />
                        {t("review.verifyAll")}
                      </button>
                    ) : null}
                  </div>
                  <EstimateBomGrid
                    // A new key per panel drops the selection of the tab left behind.
                    key={panel.id}
                    panel={panel}
                    revisionPanels={panels}
                    editor={editor}
                    editable={editable}
                    pricing={pricing}
                    filters={filtersByPanel[panel.id] ?? NO_FILTERS}
                    onFiltersChange={(next) =>
                      setFiltersByPanel((current) => ({
                        ...current,
                        [panel.id]: next,
                      }))
                    }
                  />
                </div>

                {canSeePrice ? (
                  <div className="flex flex-col gap-2">
                    <h5 className="text-sm font-semibold text-brand">
                      {t("cost.title")}
                    </h5>
                    {/* Cost lines are priced on the submitted revision, never on a draft. */}
                    <EstimateCostLines
                      panel={panel}
                      editor={editor}
                      editable={pricing}
                    />
                    <p className="text-xs text-text-tertiary">
                      {t("cost.hint")}
                    </p>
                  </div>
                ) : null}
              </>
            )}
          </div>
        ) : (
          <EmptyState bordered={false} icon="package" message={t("noPanels")} />
        )}
      </DetailSection>

      <DetailSection title={t("summary.title")}>
        <div className="overflow-x-auto rounded-lg border border-border-secondary">
          <table className="w-full min-w-[520px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="bg-surface-secondary text-left text-xs font-semibold uppercase text-text-tertiary">
                <th className="px-3 py-2">{t("panel.tag")}</th>
                <th className="px-3 py-2 text-right">{t("panel.quantity")}</th>
                {canSeePrice ? (
                  <>
                    <th className="px-3 py-2 text-right">
                      {t("panel.unitCost")}
                    </th>
                    <th className="px-3 py-2 text-right">{t("panel.total")}</th>
                  </>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {panels.map((entry, index) => (
                <tr key={entry.id}>
                  <td className="border-t border-border-secondary px-3 py-2">
                    {entry.tag}
                  </td>
                  <td className="border-t border-border-secondary px-3 py-2 text-right tabular-nums">
                    {formatNumber(
                      Number(
                        drafts[`panel:${entry.id}:quantity`] ?? entry.quantity,
                      ) || 0,
                    )}
                  </td>
                  {canSeePrice ? (
                    <>
                      <td className="border-t border-border-secondary px-3 py-2 text-right tabular-nums">
                        {formatCurrency(liveTotals[index].unitCost)}
                      </td>
                      <td className="border-t border-border-secondary px-3 py-2 text-right tabular-nums">
                        {formatCurrency(liveTotals[index].total)}
                      </td>
                    </>
                  ) : null}
                </tr>
              ))}
            </tbody>
            {canSeePrice ? (
              <tfoot>
                <tr>
                  <td
                    colSpan={3}
                    className="border-t border-border-secondary px-3 py-2 text-right font-semibold"
                  >
                    {t("summary.total")}
                  </td>
                  <td
                    className="border-t border-border-secondary px-3 py-2 text-right text-base font-bold tabular-nums"
                    data-testid="revision-total"
                  >
                    {formatCurrency(revisionTotal)}
                  </td>
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
        {canSeePrice ? (
          <p className="mt-2 text-xs text-text-tertiary">{t("summary.hint")}</p>
        ) : null}
      </DetailSection>

      <EstimatePanelModal
        isOpen={panelModal === "add"}
        onClose={() => setPanelModal(null)}
        onSubmit={(data) => edits.addPanel.mutateAsync(data)}
      />
      {panel ? (
        <EstimatePanelModal
          isOpen={panelModal === "edit"}
          onClose={() => setPanelModal(null)}
          panel={panel}
          onSubmit={async (data) => {
            const saved = await edits.updatePanel.mutateAsync({
              panelId: panel.id,
              data,
            });
            // The dialog saved the quantity itself, so a quantity typed in the field is stale.
            dropPanelDrafts(panel, false);
            return saved;
          }}
        />
      ) : null}
      <ConfirmDialog
        open={confirmDelete}
        title={t("panel.removeTitle")}
        description={t("panel.removeDescription", { tag: panel?.tag ?? "" })}
        confirmLabel={tCommon("delete")}
        cancelLabel={tCommon("cancel")}
        pending={edits.deletePanel.isPending}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          if (!panel) return;
          edits.deletePanel.mutate(panel.id, {
            onSuccess: () => dropPanelDrafts(panel, true),
            onSettled: () => setConfirmDelete(false),
          });
        }}
      />
    </>
  );
}
