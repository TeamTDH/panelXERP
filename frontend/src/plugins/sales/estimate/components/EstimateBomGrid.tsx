"use client";

import { Decimal } from "decimal.js";
import { useTranslations } from "next-intl";
import React, { useMemo, useState } from "react";

import { useAuth } from "@/kernel/core/auth/AuthContext";
import { ConfirmDialog } from "@/kernel/core/components/ui/ConfirmDialog";
import { Icon } from "@/kernel/core/components/ui/Icon";
import { LINE_TABLE_SCROLL_CLASS } from "@/kernel/core/components/ui/line-table-styles";
import { NumberInput } from "@/kernel/core/components/ui/NumberInput";
import { formatNumber } from "@/kernel/core/lib/formatters";

import { ItemPermission } from "@plugins/catalog/item/permissions/item-permission.keys";
import { useStockAvailability } from "@plugins/inventory/stock/hooks/useStockAvailability";
import { StockPermission } from "@plugins/inventory/stock/permissions/stock-permission.keys";
import { EstimateFreeLineForm } from "@plugins/sales/estimate/components/EstimateFreeLineForm";
import { EstimateItemPicker } from "@plugins/sales/estimate/components/EstimateItemPicker";
import {
  BOM_QUANTITY_DECIMALS,
  ESTIMATE_NOTE_MAX,
  ESTIMATE_UNIT_COST_MAX,
  MONEY_DECIMALS,
} from "@plugins/sales/estimate/constants";
import {
  draftKey,
  type Drafts,
} from "@plugins/sales/estimate/utils/estimate-drafts";
import {
  bomLineAmount,
  toDecimal,
} from "@plugins/sales/estimate/utils/estimate-totals";

import type { EstimateEditor } from "@plugins/sales/estimate/hooks/useEstimateEditor";
import type {
  EstimateBomLine,
  EstimatePanel,
} from "@plugins/sales/estimate/types";

const CELL = "border-b border-border-secondary px-2 py-1.5 align-middle";
const HEAD =
  "border-b border-border-secondary bg-surface-secondary px-2 py-2 text-left text-xs font-semibold uppercase text-text-tertiary";
const AI_BADGE =
  "rounded bg-info-bg px-1.5 py-0.5 text-[10px] font-bold uppercase text-info-text";
const NOT_IN_CATALOG_BADGE =
  "rounded bg-warning-bg px-1.5 py-0.5 text-[10px] font-bold uppercase text-warning-text";
const NUMBER_CELL = `${CELL} text-right tabular-nums`;
/** Read-only stock columns, in the order `stockCells` fills them. */
const STOCK_COLUMNS = ["onHand", "available", "short"] as const;

interface EstimateBomGridProps {
  panel: EstimatePanel;
  /** Every panel of the revision: an item's shortage counts what all of them need. */
  revisionPanels: readonly EstimatePanel[];
  editor: EstimateEditor;
  /** False for a submitted or superseded revision, or a reader without edit rights. */
  editable: boolean;
  /** True while sales prices the submitted revision: the unit cost becomes an input. */
  pricing?: boolean;
}

/**
 * What the revision needs of each item: Σ (BOM quantity × panel quantity) over every panel,
 * with the unsaved entries laid over the stored ones so the shortage follows what is typed.
 */
export function requiredByItem(
  panels: readonly EstimatePanel[],
  drafts: Drafts,
): Map<number, Decimal> {
  const required = new Map<number, Decimal>();
  for (const panel of panels) {
    const panelQuantity = toDecimal(
      drafts[`panel:${panel.id}:quantity`] ?? panel.quantity,
    );
    for (const line of panel.bomLines) {
      // A free-hand line has no catalog item, so there is no stock to compare it with.
      if (line.itemId === null) continue;
      const need = toDecimal(
        drafts[`bom:${line.id}:quantity`] ?? line.quantity,
      ).mul(panelQuantity);
      required.set(
        line.itemId,
        (required.get(line.itemId) ?? new Decimal(0)).add(need),
      );
    }
  }
  return required;
}

/** The materials of one panel; each row's amount follows what is typed into it. */
export function EstimateBomGrid({
  panel,
  revisionPanels,
  editor,
  editable,
  pricing = false,
}: EstimateBomGridProps) {
  const t = useTranslations("estimate");
  const tCommon = useTranslations("common");
  const { can } = useAuth();
  const { drafts, setDraft, commit, edits } = editor;
  const [lineToRemove, setLineToRemove] = useState<EstimateBomLine | null>(
    null,
  );
  const quantityDigits = { maximumFractionDigits: BOM_QUANTITY_DECIMALS };
  const moneyDigits = { maximumFractionDigits: MONEY_DECIMALS };

  const showStock = can(StockPermission.availability);
  const canSeePrice = can(ItemPermission.referencePriceRead);
  // One read for the whole revision, so switching panel tabs reuses the cached answer.
  const revisionItemIds = useMemo(
    () =>
      revisionPanels.flatMap((entry) =>
        entry.bomLines.flatMap((line) =>
          line.itemId === null ? [] : [line.itemId],
        ),
      ),
    [revisionPanels],
  );
  const stock = useStockAvailability(revisionItemIds, showStock);
  const required = requiredByItem(revisionPanels, drafts);
  const columnCount =
    6 + (canSeePrice ? 2 : 0) + (showStock ? 3 : 0) + (editable ? 1 : 0);

  /** On hand, available and short of one item; a failed read shows a dash and blocks nothing. */
  const stockCells = (line: EstimateBomLine) => {
    if (line.itemId === null) {
      return [t("emptyValue"), t("emptyValue"), t("emptyValue")];
    }
    if (stock.isLoading) {
      const placeholder = (
        <span
          className="inline-block h-3 w-10 animate-pulse rounded bg-surface-secondary"
          aria-label={t("bom.stockLoading")}
        />
      );
      return [placeholder, placeholder, placeholder];
    }
    const row = stock.byItem.get(line.itemId);
    if (stock.isError || !row) {
      return [t("emptyValue"), t("emptyValue"), t("emptyValue")];
    }
    const short = Decimal.max(
      0,
      (required.get(line.itemId) ?? new Decimal(0)).sub(row.available),
    );
    return [
      formatNumber(row.onHand, quantityDigits),
      formatNumber(row.available, quantityDigits),
      <span
        key="short"
        className={
          short.isZero() ? undefined : "font-semibold text-danger-text"
        }
      >
        {formatNumber(short.toNumber(), quantityDigits)}
      </span>,
    ];
  };

  return (
    <>
      <div className="flex flex-col gap-2">
        <div className={LINE_TABLE_SCROLL_CLASS}>
          <table className="w-full min-w-[820px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className={HEAD}>{t("bom.code")}</th>
                <th className={HEAD}>{t("bom.name")}</th>
                <th className={HEAD}>{t("bom.brand")}</th>
                <th className={HEAD}>{t("bom.unit")}</th>
                <th className={`${HEAD} text-right`}>{t("bom.quantity")}</th>
                {showStock ? (
                  <>
                    <th className={`${HEAD} text-right`}>{t("bom.onHand")}</th>
                    <th className={`${HEAD} text-right`}>
                      {t("bom.available")}
                    </th>
                    <th className={`${HEAD} text-right`}>{t("bom.short")}</th>
                  </>
                ) : null}
                {canSeePrice ? (
                  <>
                    <th className={`${HEAD} text-right`}>
                      {t("bom.unitCost")}
                    </th>
                    <th className={`${HEAD} text-right`}>{t("bom.amount")}</th>
                  </>
                ) : null}
                <th className={HEAD}>{t("bom.note")}</th>
                {editable ? <th className={`${HEAD} w-20`} /> : null}
              </tr>
            </thead>
            <tbody>
              {panel.bomLines.length === 0 ? (
                <tr>
                  <td
                    colSpan={columnCount}
                    className={`${CELL} text-center text-text-secondary`}
                  >
                    {t("bom.empty")}
                  </td>
                </tr>
              ) : null}
              {panel.bomLines.map((line) => {
                const quantityField = {
                  kind: "bom",
                  id: line.id,
                  field: "quantity",
                } as const;
                const quantity =
                  drafts[draftKey(quantityField)] ?? line.quantity;
                const unitCostField = {
                  kind: "bom",
                  id: line.id,
                  field: "unitCost",
                } as const;
                const unitCost =
                  drafts[draftKey(unitCostField)] ?? line.unitCost ?? 0;

                const aiPending = line.isAiGenerated && !line.isVerified;
                // A free-hand line has no code, so its name stands in where the code names it.
                const lineName = line.itemCode || line.itemName;

                return (
                  <tr
                    key={line.id}
                    className={aiPending ? "bg-warning-bg" : undefined}
                    data-ai-unverified={aiPending ? "true" : undefined}
                  >
                    <td
                      className={`${CELL} font-mono`}
                      data-testid={`bom-code-${line.id}`}
                    >
                      {line.itemCode || t("emptyValue")}
                    </td>
                    <td className={CELL}>
                      {line.itemName}
                      {line.itemId === null ? (
                        <span
                          className={`${NOT_IN_CATALOG_BADGE} ml-2`}
                          data-testid={`bom-not-in-catalog-${line.id}`}
                        >
                          {t("bom.notInCatalog")}
                        </span>
                      ) : null}
                      {line.isAiGenerated ? (
                        <div className="mt-1 flex flex-col gap-0.5">
                          <span className="flex items-center gap-1.5">
                            <span className={AI_BADGE}>{t("review.ai")}</span>
                            {line.aiConfidence != null ? (
                              <span
                                className="text-xs text-text-secondary"
                                title={t("review.confidence")}
                              >
                                {`${Math.round(line.aiConfidence * 100)}%`}
                              </span>
                            ) : null}
                            {line.isVerified ? (
                              <span
                                className="text-success-text"
                                role="img"
                                aria-label={t("review.verified")}
                                title={t("review.verified")}
                              >
                                <Icon name="circle-check" size={14} />
                              </span>
                            ) : null}
                          </span>
                          {line.aiNote ? (
                            <span className="text-xs text-text-secondary">
                              {line.aiNote}
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                    </td>
                    <td className={CELL}>
                      {line.itemBrand || t("emptyValue")}
                    </td>
                    <td className={CELL}>{line.itemUnit}</td>
                    <td className={NUMBER_CELL}>
                      {editable ? (
                        <NumberInput
                          aria-label={t("bom.quantityOf", {
                            code: lineName,
                          })}
                          className="w-28 text-right"
                          value={quantity}
                          decimalScale={BOM_QUANTITY_DECIMALS}
                          allowNegative={false}
                          onChange={(event) =>
                            setDraft(quantityField, event.target.value)
                          }
                          onBlur={() => commit(quantityField, line.quantity)}
                        />
                      ) : (
                        formatNumber(line.quantity, quantityDigits)
                      )}
                    </td>
                    {showStock
                      ? stockCells(line).map((content, index) => (
                          <td
                            key={STOCK_COLUMNS[index]}
                            className={NUMBER_CELL}
                            data-testid={`bom-stock-${STOCK_COLUMNS[index]}-${line.id}`}
                          >
                            {content}
                          </td>
                        ))
                      : null}
                    {canSeePrice ? (
                      <>
                        <td className={NUMBER_CELL}>
                          {pricing ? (
                            <NumberInput
                              aria-label={t("bom.unitCostOf", {
                                code: lineName,
                              })}
                              className="w-32 text-right"
                              value={unitCost}
                              decimalScale={MONEY_DECIMALS}
                              allowNegative={false}
                              max={ESTIMATE_UNIT_COST_MAX}
                              onChange={(event) =>
                                setDraft(unitCostField, event.target.value)
                              }
                              onBlur={() =>
                                commit(unitCostField, line.unitCost ?? 0)
                              }
                            />
                          ) : (
                            formatNumber(line.unitCost ?? 0, moneyDigits)
                          )}
                        </td>
                        <td
                          className={`${NUMBER_CELL} font-semibold`}
                          data-testid={`bom-amount-${line.id}`}
                        >
                          {formatNumber(bomLineAmount(quantity, unitCost))}
                        </td>
                      </>
                    ) : null}
                    <td className={CELL}>
                      {editable ? (
                        <input
                          aria-label={t("bom.noteOf", { code: lineName })}
                          className="w-44 rounded-md border border-border-secondary bg-surface-primary px-2 py-1.5 text-sm"
                          defaultValue={line.note ?? ""}
                          maxLength={ESTIMATE_NOTE_MAX}
                          onBlur={(event) => {
                            const note = event.target.value.trim();
                            if (note !== (line.note ?? "")) {
                              edits.updateBomLine.mutate({
                                lineId: line.id,
                                data: { note: note || null },
                              });
                            }
                          }}
                        />
                      ) : (
                        line.note || t("emptyValue")
                      )}
                    </td>
                    {editable ? (
                      <td className={CELL}>
                        <div className="flex items-center gap-2">
                          {aiPending ? (
                            <button
                              type="button"
                              className="cursor-pointer text-success-text"
                              aria-label={t("review.verifyLine", {
                                code: lineName,
                              })}
                              title={t("review.verify")}
                              disabled={
                                edits.verifyBomLine.isPending &&
                                edits.verifyBomLine.variables === line.id
                              }
                              onClick={() =>
                                edits.verifyBomLine.mutate(line.id)
                              }
                            >
                              <Icon name="check" size={16} />
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="cursor-pointer text-danger-text"
                            aria-label={t("bom.removeLine", {
                              code: lineName,
                            })}
                            onClick={() => setLineToRemove(line)}
                          >
                            <Icon name="trash" size={16} />
                          </button>
                        </div>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {editable ? (
          <div className="flex flex-wrap items-end gap-3">
            <div className="max-w-md flex-1">
              <EstimateItemPicker
                disabled={edits.addBomLine.isPending}
                onPick={(item) =>
                  edits.addBomLine.mutate({
                    panelId: panel.id,
                    data: { itemId: item.id, quantity: 1 },
                  })
                }
              />
            </div>
            <EstimateFreeLineForm
              disabled={edits.addBomLine.isPending}
              onAdd={(line, done) =>
                edits.addBomLine.mutate(
                  { panelId: panel.id, data: { ...line, quantity: 1 } },
                  { onSuccess: done },
                )
              }
            />
          </div>
        ) : null}
      </div>
      <ConfirmDialog
        open={lineToRemove !== null}
        title={t("bom.removeTitle")}
        description={t("bom.removeDescription", {
          code: lineToRemove
            ? lineToRemove.itemCode || lineToRemove.itemName
            : "",
        })}
        confirmLabel={tCommon("delete")}
        cancelLabel={tCommon("cancel")}
        pending={edits.deleteBomLine.isPending}
        onCancel={() => setLineToRemove(null)}
        onConfirm={() => {
          if (!lineToRemove) return;
          edits.deleteBomLine.mutate(lineToRemove.id, {
            onSettled: () => setLineToRemove(null),
          });
        }}
      />
    </>
  );
}
