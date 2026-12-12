"use client";

import { useTranslations } from "next-intl";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { DetailSection } from "@/kernel/core/components/ui/DetailSection";
import { LINE_TABLE_SCROLL_CLASS } from "@/kernel/core/components/ui/line-table-styles";
import { NumberInput } from "@/kernel/core/components/ui/NumberInput";
import { formatCurrency, formatNumber } from "@/kernel/core/lib/formatters";

import { useUndoKeys } from "@plugins/sales/estimate/components/BomSaveBar";
import { useDraftHistory } from "@plugins/sales/estimate/hooks/useDraftHistory";
import {
  PERCENT_DECIMALS,
  type DiscountType,
} from "@plugins/sales/quotation/constants";
import { useMarginGrid } from "@plugins/sales/quotation/hooks/useMarginGrid";
import {
  parseDiscount,
  parseMargin,
} from "@plugins/sales/quotation/utils/quotation-drafts";
import {
  computeQuotationFigures,
  toRoman,
} from "@plugins/sales/quotation/utils/quotation-pricing";

import { QuotationPanelBom } from "./QuotationPanelBom";
import { QuotationTotals } from "./QuotationTotals";

import type {
  QuotationVersion,
  UpdateQuotationPricingDto,
} from "@plugins/sales/quotation/types";

const CELL = "border-b border-border-secondary px-2 py-1.5 align-middle";
const HEAD =
  "border-b border-border-secondary bg-surface-secondary px-2 py-2 text-left text-xs font-semibold uppercase text-text-tertiary";
const NUMBER_CELL = `${CELL} text-right tabular-nums`;
const BUTTON =
  "inline-flex cursor-pointer items-center gap-1 rounded-[7px] border border-border-secondary px-3 py-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-50";

/** The draft key of a panel's margin in the undo history. */
const marginKey = (lineId: number) => `margin:${lineId}`;

/** Two typed margins are the same when they read as the same number ("1.50" is "1.5"). */
function sameMargin(a: string, b: string): boolean {
  const left = parseMargin(a);
  const right = parseMargin(b);
  return left !== null && right !== null ? left === right : a === b;
}

interface QuotationPricingEditorProps {
  version: QuotationVersion;
  /** False for a version that is not a draft, or a reader without edit rights. */
  editable: boolean;
  saving: boolean;
  /** `onError` must be called when the Save is refused: what it sent is then still a draft. */
  onSave: (dto: UpdateQuotationPricingDto, onError: () => void) => void;
  /** Told whether the typed figures differ from the stored ones. */
  onDirtyChange?: (dirty: boolean) => void;
}

/**
 * One section per panel (Roman-numbered as in the company quotation) with its quantity,
 * margin, unit price and amount, the panel's materials beneath it, and the totals. In a draft
 * every figure is computed here from what is typed and is for reference only; Save sends the
 * margins, discount and VAT, and the server's stored totals replace them.
 */
export function QuotationPricingEditor({
  version,
  editable,
  saving,
  onSave,
  onDirtyChange,
}: QuotationPricingEditorProps) {
  const t = useTranslations("quotation");

  const saved = useMemo(
    () => ({
      margins: Object.fromEntries(
        version.lines.map((line) => [line.id, String(line.marginPercent)]),
      ) as Record<number, string>,
      discountType: version.discountType,
      discountValue: String(version.discountValue),
      vatRate: String(version.vatRate),
    }),
    [version],
  );
  // The typed margins live in an undo history; what is not typed is the stored value.
  const history = useDraftHistory();
  const {
    drafts: marginDrafts,
    set: setDraft,
    setMany,
    reset,
    undo,
    redo,
  } = history;
  const margins = useMemo(
    () =>
      Object.fromEntries(
        version.lines.map((line) => [
          line.id,
          marginDrafts[marginKey(line.id)] ?? saved.margins[line.id],
        ]),
      ) as Record<number, string>,
    [version, marginDrafts, saved],
  );
  const grid = useMarginGrid({
    lineIds: version.lines.map((line) => line.id),
    enabled: editable,
    textOf: (row) => margins[version.lines[row].id] ?? "",
    keyOf: marginKey,
    apply: setMany,
  });
  const { clearMarks } = grid;
  const [discountType, setDiscountType] = useState<DiscountType>(
    saved.discountType,
  );
  const [discountValue, setDiscountValue] = useState(saved.discountValue);
  const [vatRate, setVatRate] = useState(saved.vatRate);

  const marginErrors = new Set(
    version.lines
      .filter((line) => parseMargin(margins[line.id] ?? "") === null)
      .map((line) => line.id),
  );
  /** A margin that cannot be saved, or that a paste or fill refused: shown red. */
  const marginMarked = (lineId: number) =>
    marginErrors.has(lineId) || grid.refused.has(lineId);
  const parsedDiscount = parseDiscount(discountValue, discountType);

  const live = computeQuotationFigures({
    lines: version.lines.map((line) => ({
      unitCost: line.unitCost,
      marginPercent: margins[line.id] ?? line.marginPercent,
      quantity: line.quantity,
    })),
    discountType,
    discountValue,
    vatRate,
  });

  let discountError: string | null = null;
  if (parsedDiscount === null) {
    discountError = t(
      discountType === "percent"
        ? "validation.discountPercentInvalid"
        : "validation.discountInvalid",
    );
  } else if (live.discountTooLarge) {
    discountError = t("validation.discountTooLarge");
  }

  const changedLines = version.lines.filter(
    (line) => !sameMargin(margins[line.id], saved.margins[line.id]),
  );
  const dirty =
    changedLines.length > 0 ||
    discountType !== saved.discountType ||
    discountValue !== saved.discountValue ||
    vatRate !== saved.vatRate;
  const valid = marginErrors.size === 0 && discountError === null;

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  // Leaving the version (another one pinned) leaves nothing unsaved behind.
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  // What a Save carries is cleared from the history once the stored margins change: the effect
  // follows the margin values, not the version object, so a terms Save or a refetch that changes
  // no margin leaves what is typed alone.
  const sentRef = useRef<Record<string, string>>({});
  const savedSignature = JSON.stringify(saved.margins);
  useEffect(() => {
    reset(sentRef.current, (key) => key.startsWith("margin:"));
    sentRef.current = {};
    clearMarks();
  }, [savedSignature, reset, clearMarks]);
  // Once a Save ends, what it sent is settled or refused. A refused one must not stay: a later
  // read that changes another panel's margin would clear the draft the user still holds. This
  // runs after the effect above, so a successful Save has already cleared its own margins.
  const wasSaving = useRef(false);
  useEffect(() => {
    if (wasSaving.current && !saving) sentRef.current = {};
    wasSaving.current = saving;
  }, [saving]);

  // Ctrl+Z / Ctrl+Y act only on a draft that is not being saved.
  const stepAllowed = editable && !saving;
  const undoStep = useCallback(() => {
    if (!stepAllowed) return;
    undo();
    clearMarks();
  }, [stepAllowed, undo, clearMarks]);
  const redoStep = useCallback(() => {
    if (!stepAllowed) return;
    redo();
    clearMarks();
  }, [stepAllowed, redo, clearMarks]);
  useUndoKeys(undoStep, redoStep);

  const save = () => {
    sentRef.current = { ...marginDrafts };
    onSave(
      {
        lines: version.lines.map((line) => ({
          lineId: line.id,
          marginPercent: parseMargin(margins[line.id] ?? "") ?? 0,
        })),
        discountType,
        discountValue: parsedDiscount ?? 0,
        vatRate: Number(vatRate),
      },
      // A refusal can come back before `saving` was ever rendered, so the effect above cannot
      // be relied on to forget what was sent.
      () => {
        sentRef.current = {};
      },
    );
  };

  const figures = editable
    ? live
    : {
        lines: version.lines,
        subtotal: version.subtotal,
        discountAmount: version.discountAmount,
        taxable: version.taxable,
        vatAmount: version.vatAmount,
        total: version.total,
      };

  return (
    <DetailSection
      title={t("panels.title")}
      action={
        editable ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={BUTTON}
              disabled={!history.canUndo || saving}
              onClick={undoStep}
            >
              {t("pricing.undo")}
            </button>
            <button
              type="button"
              className={BUTTON}
              disabled={!history.canRedo || saving}
              onClick={redoStep}
            >
              {t("pricing.redo")}
            </button>
            <button
              type="button"
              className="inline-flex cursor-pointer items-center gap-1 rounded-[7px] border border-brand bg-brand px-4 py-1.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!dirty || !valid || saving}
              onClick={save}
            >
              {t("pricing.save")}
            </button>
          </div>
        ) : null
      }
    >
      <div className="flex flex-col gap-5" {...grid.wrapperProps}>
        {version.lines.map((line, index) => {
          const priced = figures.lines[index];
          return (
            <section
              key={line.id}
              className="flex flex-col gap-2"
              data-testid={`panel-${line.id}`}
            >
              <div className={LINE_TABLE_SCROLL_CLASS}>
                <table
                  // A drag across the cells selects cells, not the page text under them.
                  className={`w-full min-w-[820px] border-separate border-spacing-0 text-sm ${editable ? "select-none" : ""}`}
                >
                  <thead>
                    <tr>
                      <th className={`${HEAD} w-12`}>{t("panels.position")}</th>
                      <th className={HEAD}>{t("panels.panel")}</th>
                      <th className={`${HEAD} text-right`}>
                        {t("panels.quantity")}
                      </th>
                      <th className={`${HEAD} text-right`}>
                        {t("panels.unitCost")}
                      </th>
                      <th className={`${HEAD} text-right`}>
                        {t("panels.margin")}
                      </th>
                      <th className={`${HEAD} text-right`}>
                        {t("panels.unitPrice")}
                      </th>
                      <th className={`${HEAD} text-right`}>
                        {t("panels.amount")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className={`${CELL} font-semibold`}>
                        {toRoman(index + 1)}
                      </td>
                      <td className={CELL}>
                        <div className="font-semibold text-text-primary">
                          {line.tag}
                        </div>
                        {line.description ? (
                          <div className="text-text-secondary">
                            {line.description}
                          </div>
                        ) : null}
                      </td>
                      <td className={NUMBER_CELL}>{line.quantity}</td>
                      <td className={NUMBER_CELL}>
                        {formatCurrency(line.unitCost)}
                      </td>
                      <td
                        className={`${NUMBER_CELL} ${editable && grid.inSelection(index) ? "bg-info-bg" : ""}`}
                        {...(editable ? grid.tdProps(index) : {})}
                      >
                        {editable ? (
                          <NumberInput
                            aria-label={t("panels.marginOf", { tag: line.tag })}
                            aria-invalid={marginMarked(line.id)}
                            error={marginMarked(line.id)}
                            className="w-24 text-right"
                            value={margins[line.id] ?? ""}
                            decimalScale={PERCENT_DECIMALS}
                            allowNegative={false}
                            {...grid.cellProps(index)}
                            onChange={(event) => {
                              setDraft(marginKey(line.id), event.target.value);
                              clearMarks();
                            }}
                          />
                        ) : (
                          `${formatNumber(line.marginPercent, { maximumFractionDigits: PERCENT_DECIMALS })}%`
                        )}
                      </td>
                      <td
                        className={`${NUMBER_CELL} font-semibold`}
                        data-testid={`unit-price-${line.id}`}
                      >
                        {formatCurrency(priced.unitPrice)}
                      </td>
                      <td
                        className={`${NUMBER_CELL} font-semibold`}
                        data-testid={`amount-${line.id}`}
                      >
                        {formatCurrency(priced.amount)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <QuotationPanelBom line={line} />
            </section>
          );
        })}

        {grid.skipped > 0 ? (
          <p role="status" className="text-sm text-danger-text">
            {t("pricing.skipped", { count: grid.skipped })}
          </p>
        ) : null}

        <QuotationTotals
          editable={editable}
          discountType={editable ? discountType : version.discountType}
          discountValue={editable ? discountValue : version.discountValue}
          vatRate={editable ? vatRate : version.vatRate}
          subtotal={figures.subtotal}
          discountAmount={figures.discountAmount}
          taxable={figures.taxable}
          vatAmount={figures.vatAmount}
          total={figures.total}
          discountError={editable ? discountError : null}
          onDiscountType={setDiscountType}
          onDiscountValue={setDiscountValue}
          onVatRate={setVatRate}
        />
      </div>
    </DetailSection>
  );
}
