"use client";

import { Decimal } from "decimal.js";
import { useTranslations } from "next-intl";
import React, { useMemo, useRef, useState } from "react";

import { useAuth } from "@/kernel/core/auth/AuthContext";
import { ConfirmDialog } from "@/kernel/core/components/ui/ConfirmDialog";
import { Icon } from "@/kernel/core/components/ui/Icon";
import { LINE_TABLE_SCROLL_CLASS } from "@/kernel/core/components/ui/line-table-styles";
import { NumberInput } from "@/kernel/core/components/ui/NumberInput";
import { formatNumber } from "@/kernel/core/lib/formatters";

import { ItemPermission } from "@plugins/catalog/item/permissions/item-permission.keys";
import { useStockAvailability } from "@plugins/inventory/stock/hooks/useStockAvailability";
import { StockPermission } from "@plugins/inventory/stock/permissions/stock-permission.keys";
import { EstimateCodeCell } from "@plugins/sales/estimate/components/EstimateCodeCell";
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
  newLineIds,
  type DraftField,
  type Drafts,
} from "@plugins/sales/estimate/utils/estimate-drafts";
import {
  bomLineAmount,
  toDecimal,
} from "@plugins/sales/estimate/utils/estimate-totals";
import {
  parseCanonicalQuantity,
  parseQuantity,
  parseTsv,
  quantityToClipboard,
  toTsv,
} from "@plugins/sales/estimate/utils/grid-clipboard";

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
const NEW_BADGE =
  "rounded bg-success-bg px-1.5 py-0.5 text-[10px] font-bold uppercase text-success-text";
const SELECTED_CELL = "bg-info-bg";
const BAD_CELL = "border-danger-text";
/** A paste carries at most this many rows, like one bulk save. */
const ESTIMATE_PASTE_MAX_ROWS = 200;
const NOT_IN_CATALOG_BADGE =
  "rounded bg-warning-bg px-1.5 py-0.5 text-[10px] font-bold uppercase text-warning-text";
const NUMBER_CELL = `${CELL} text-right tabular-nums`;
/** Read-only stock columns, in the order `stockCells` fills them. */
const STOCK_COLUMNS = ["onHand", "available", "short"] as const;
/** The cells the reader can select and move between, left to right. */
const EDIT_COLUMNS = ["quantity", "note"] as const;

interface CellPosition {
  row: number;
  col: number;
}
interface CellSelection {
  anchor: CellPosition;
  focus: CellPosition;
}

/** Whether the rectangle between the anchor and the focus covers the cell. */
function selectionHolds(
  selection: CellSelection | null,
  row: number,
  col: number,
): boolean {
  if (!selection) return false;
  const { anchor, focus } = selection;
  return (
    row >= Math.min(anchor.row, focus.row) &&
    row <= Math.max(anchor.row, focus.row) &&
    col >= Math.min(anchor.col, focus.col) &&
    col <= Math.max(anchor.col, focus.col)
  );
}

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
    // A line typed or pasted in and not saved yet needs stock like a saved one.
    for (const id of newLineIds(drafts, panel.id)) {
      const itemId = Number(drafts[`new:${id}:itemId`]);
      if (!Number.isInteger(itemId) || itemId <= 0) continue;
      const need = toDecimal(drafts[`new:${id}:quantity`] ?? 0).mul(
        panelQuantity,
      );
      required.set(itemId, (required.get(itemId) ?? new Decimal(0)).add(need));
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
  const { drafts, setDraft, commit, edits, dirty, failedKeys } = editor;
  // Deleting, verifying and adding by dialog refetch the revision under the unsaved drafts.
  const lockedByDraft = dirty;
  const lockedTitle = lockedByDraft ? t("bom.lockedByDraft") : undefined;
  const [lineToRemove, setLineToRemove] = useState<EstimateBomLine | null>(
    null,
  );
  const [selection, setSelection] = useState<CellSelection | null>(null);
  const [pasteReport, setPasteReport] = useState<{
    skippedRows: number;
    invalid: number;
  } | null>(null);
  // Cells ("row:col") whose pasted text was refused; they keep what they held before.
  const [badCells, setBadCells] = useState<ReadonlySet<string>>(new Set());
  const dragging = useRef(false);
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const quantityDigits = { maximumFractionDigits: BOM_QUANTITY_DECIMALS };
  const moneyDigits = { maximumFractionDigits: MONEY_DECIMALS };

  const showStock = can(StockPermission.availability);
  const canSeePrice = can(ItemPermission.referencePriceRead);
  // One read for the whole revision, so switching panel tabs reuses the cached answer.
  const revisionItemIds = useMemo(
    () => [
      ...revisionPanels.flatMap((entry) =>
        entry.bomLines.flatMap((line) =>
          line.itemId === null ? [] : [line.itemId],
        ),
      ),
      // Unsaved new lines need their stock read too.
      ...Object.keys(drafts).flatMap((key) =>
        /^new:-\d+:itemId$/.test(key) && Number(drafts[key]) > 0
          ? [Number(drafts[key])]
          : [],
      ),
    ],
    [revisionPanels, drafts],
  );
  const stock = useStockAvailability(revisionItemIds, showStock);
  const required = requiredByItem(revisionPanels, drafts);
  const columnCount =
    6 + (canSeePrice ? 2 : 0) + (showStock ? 3 : 0) + (editable ? 1 : 0);

  // The saved lines, then the lines typed or pasted in that Save has not stored yet.
  const rows: Array<{ line: EstimateBomLine; isNew: boolean }> = [
    ...panel.bomLines.map((line) => ({ line, isNew: false })),
    ...newLineIds(drafts, panel.id).map((id) => ({
      isNew: true,
      line: {
        id,
        itemId: Number(drafts[`new:${id}:itemId`]) || null,
        itemCode: drafts[`new:${id}:itemCode`] ?? "",
        itemName: drafts[`new:${id}:itemName`] ?? "",
        itemBrand: drafts[`new:${id}:itemBrand`] ?? null,
        itemUnit: drafts[`new:${id}:itemUnit`] ?? "",
        quantity: 0,
        unitCost: Number(drafts[`new:${id}:unitCost`] ?? 0),
        note: null,
      },
    })),
  ];

  const focusCell = ({ row, col }: CellPosition) => {
    const input = inputs.current.get(`${row}:${col}`);
    input?.focus();
    input?.select?.();
  };
  const place = (cell: CellPosition) => {
    setSelection({ anchor: cell, focus: cell });
    focusCell(cell);
  };
  /** Grows the selection from its anchor; the keyboard focus stays where it is. */
  const extend = (from: CellPosition, to: CellPosition) =>
    setSelection((current) => ({ anchor: current?.anchor ?? from, focus: to }));
  const clamp = ({ row, col }: CellPosition): CellPosition => ({
    row: Math.min(Math.max(row, 0), rows.length - 1),
    col: Math.min(Math.max(col, 0), EDIT_COLUMNS.length - 1),
  });
  /** The draft entry behind a cell: a quantity (col 0) or a note (col 1) of a saved or new line. */
  const fieldAt = (row: number, col: number): DraftField => ({
    kind: rows[row].isNew ? "new" : "bom",
    id: rows[row].line.id,
    field: col === 0 ? "quantity" : "note",
  });
  const valueAt = (row: number, col: number): string => {
    const { line } = rows[row];
    return (
      drafts[draftKey(fieldAt(row, col))] ??
      (col === 0 ? String(line.quantity) : (line.note ?? ""))
    );
  };
  /** The entry a text would make, or `null` when the cell refuses it. */
  const entryFor = (col: number, text: string, stored = false) => {
    if (col === 0) {
      // Pasted text follows the Vietnamese rules; a value read off a cell is already stored.
      const quantity = stored
        ? parseCanonicalQuantity(text)
        : parseQuantity(text);
      return quantity === null ? null : String(quantity);
    }
    // A note is one line in its input, so a pasted line break becomes a space.
    const note = text.replace(/\s*[\r\n]+\s*/g, " ").trim();
    return note.length > ESTIMATE_NOTE_MAX ? null : note;
  };
  /** Typing into a refused cell takes its red mark away. */
  const clearBad = (row: number, col: number) =>
    setBadCells((current) => {
      if (!current.has(`${row}:${col}`)) return current;
      const next = new Set(current);
      next.delete(`${row}:${col}`);
      return next;
    });
  // Clamped: rows can disappear (a refetch, a delete) while the selection still points at them.
  const bounds = (range: CellSelection) => ({
    top: Math.min(range.anchor.row, range.focus.row),
    bottom: Math.min(
      Math.max(range.anchor.row, range.focus.row),
      rows.length - 1,
    ),
    left: Math.min(range.anchor.col, range.focus.col),
    right: Math.max(range.anchor.col, range.focus.col),
  });

  /** Writes `text` into every cell of the selection's column cells; one undo step. */
  const fillSelection = (source: CellPosition) => {
    if (!selection) return;
    const { top, bottom } = bounds(selection);
    const text = valueAt(source.row, source.col);
    const entries: Record<string, string> = {};
    const refused = new Set<string>();
    for (let row = top; row <= bottom; row += 1) {
      const entry = entryFor(source.col, text, true);
      if (entry === null) refused.add(`${row}:${source.col}`);
      else entries[draftKey(fieldAt(row, source.col))] = entry;
    }
    if (Object.keys(entries).length > 0) editor.setDrafts(entries);
    setBadCells(refused);
    setPasteReport(
      refused.size > 0 ? { skippedRows: 0, invalid: refused.size } : null,
    );
  };

  const isCellInput = (target: EventTarget) =>
    target instanceof HTMLElement && target.dataset.gridCell !== undefined;

  const onPaste = (event: React.ClipboardEvent) => {
    // Only a grid cell takes a paste; the unit cost field keeps its own.
    if (!editable || !selection || rows.length === 0) return;
    if (!isCellInput(event.target)) return;
    const text = event.clipboardData.getData("text/plain");
    const pasted = parseTsv(text);
    if (pasted.length === 0) return;

    const { top, bottom, left, right } = bounds(selection);
    const single = pasted.length === 1 && pasted[0].length === 1;
    const oneCell = bottom === top && right === left;
    // One piece of text into one note is an ordinary paste at the caret.
    if (single && oneCell && left === 1) return;
    event.preventDefault();
    const entries: Record<string, string> = {};
    const refused = new Set<string>();
    const put = (row: number, col: number, cell: string) => {
      const entry = entryFor(col, cell);
      if (entry === null) refused.add(`${row}:${col}`);
      else entries[draftKey(fieldAt(row, col))] = entry;
    };

    if (single && (bottom > top || right > left)) {
      // One value over a selected block fills the whole block.
      for (let row = top; row <= bottom; row += 1) {
        for (let col = left; col <= right; col += 1) {
          put(row, col, pasted[0][0]);
        }
      }
    } else {
      pasted.slice(0, ESTIMATE_PASTE_MAX_ROWS).forEach((cells, offset) => {
        const row = top + offset;
        if (row >= rows.length) return;
        cells.forEach((cell, shift) => {
          const col = left + shift;
          if (col < EDIT_COLUMNS.length) put(row, col, cell);
        });
      });
    }

    const appliedRows = Math.min(
      pasted.length,
      ESTIMATE_PASTE_MAX_ROWS,
      rows.length - top,
    );
    const skippedRows =
      single && (bottom > top || right > left)
        ? 0
        : pasted.length - appliedRows;
    if (Object.keys(entries).length > 0) editor.setDrafts(entries);
    setBadCells(refused);
    setPasteReport(
      skippedRows > 0 || refused.size > 0
        ? { skippedRows, invalid: refused.size }
        : null,
    );
  };

  const onCopy = (event: React.ClipboardEvent) => {
    if (!editable || !selection || !isCellInput(event.target)) return;
    const target = event.target as HTMLInputElement;
    const { top, bottom, left, right } = bounds(selection);
    // Part of the text of one cell, picked with the mouse, is a plain copy of that text. The
    // whole text selected (as moving into a cell does) is not: it is the cell, or the block.
    const partial =
      target.selectionStart !== null &&
      target.selectionStart !== target.selectionEnd &&
      !(
        target.selectionStart === 0 &&
        target.selectionEnd === target.value.length
      );
    if (partial && top === bottom && left === right) return;
    const block: string[][] = [];
    for (let row = top; row <= bottom; row += 1) {
      const cells: string[] = [];
      for (let col = left; col <= right; col += 1) {
        const value = valueAt(row, col);
        cells.push(col === 0 ? quantityToClipboard(value) : value);
      }
      block.push(cells);
    }
    event.clipboardData.setData("text/plain", toTsv(block));
    event.preventDefault();
  };

  const inSelection = (row: number, col: number) =>
    selectionHolds(selection, row, col);

  const onCellKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>,
    here: CellPosition,
  ) => {
    // Shift grows the selection from its moving end; a plain key moves from the active cell.
    const from = event.shiftKey ? (selection?.focus ?? here) : here;
    const input = event.currentTarget;
    const atStart = (input.selectionStart ?? 0) === 0;
    const atEnd = (input.selectionEnd ?? 0) >= input.value.length;
    const step = (dRow: number, dCol: number) => {
      const next = clamp({ row: from.row + dRow, col: from.col + dCol });
      if (event.shiftKey && event.key !== "Enter") extend(here, next);
      else place(next);
    };
    // Enter that commits an IME word (Vietnamese Telex) must not leave the cell.
    if (event.nativeEvent.isComposing) return;
    // Ctrl+Enter fills the selected cells of this column with the value of this one.
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      fillSelection(here);
      return;
    }
    switch (event.key) {
      case "Enter":
        event.preventDefault();
        step(event.shiftKey ? -1 : 1, 0);
        break;
      case "ArrowDown":
        event.preventDefault();
        step(1, 0);
        break;
      case "ArrowUp":
        event.preventDefault();
        step(-1, 0);
        break;
      case "ArrowRight":
        // Inside a text the arrows move the caret; they leave the cell only at its edge.
        if (event.shiftKey || atEnd) {
          event.preventDefault();
          step(0, 1);
        }
        break;
      case "ArrowLeft":
        if (event.shiftKey || atStart) {
          event.preventDefault();
          step(0, -1);
        }
        break;
      case "Tab": {
        const index = here.row * EDIT_COLUMNS.length + here.col;
        const target = index + (event.shiftKey ? -1 : 1);
        // Off either end Tab leaves the grid as it always did.
        if (target < 0 || target >= rows.length * EDIT_COLUMNS.length) break;
        event.preventDefault();
        place({
          row: Math.floor(target / EDIT_COLUMNS.length),
          col: target % EDIT_COLUMNS.length,
        });
        break;
      }
      default:
    }
  };
  /** The mouse handlers and ref that make one input a selectable cell. */
  const cellProps = (position: CellPosition) => ({
    "data-grid-cell": "",
    ref: (element: HTMLInputElement | null) => {
      const key = `${position.row}:${position.col}`;
      if (element) inputs.current.set(key, element);
      else inputs.current.delete(key);
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) =>
      onCellKeyDown(event, position),
    onFocus: () =>
      setSelection((current) =>
        selectionHolds(current, position.row, position.col)
          ? current
          : { anchor: position, focus: position },
      ),
  });
  const tdProps = (position: CellPosition) => ({
    "data-selected": inSelection(position.row, position.col)
      ? "true"
      : undefined,
    onMouseDown: (event: React.MouseEvent) => {
      if (event.shiftKey && selection) {
        extend(selection.anchor, position);
        return;
      }
      dragging.current = true;
      setSelection({ anchor: position, focus: position });
    },
    onMouseEnter: () => {
      if (dragging.current) extend(position, position);
    },
  });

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
          <table
            className="w-full min-w-[820px] border-separate border-spacing-0 text-sm"
            onPaste={onPaste}
            onCopy={onCopy}
            onMouseUp={() => {
              dragging.current = false;
            }}
            onMouseLeave={() => {
              dragging.current = false;
            }}
          >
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
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={columnCount}
                    className={`${CELL} text-center text-text-secondary`}
                  >
                    {t("bom.empty")}
                  </td>
                </tr>
              ) : null}
              {rows.map(({ line, isNew }, rowIndex) => {
                const quantityField: DraftField = {
                  kind: isNew ? "new" : "bom",
                  id: line.id,
                  field: "quantity",
                };
                const noteField: DraftField = {
                  kind: isNew ? "new" : "bom",
                  id: line.id,
                  field: "note",
                };
                const quantity =
                  drafts[draftKey(quantityField)] ?? line.quantity;
                const unitCostField = {
                  kind: "bom",
                  id: line.id,
                  field: "unitCost",
                } as const;
                const unitCost = isNew
                  ? (line.unitCost ?? 0)
                  : (drafts[draftKey(unitCostField)] ?? line.unitCost ?? 0);
                const note = drafts[draftKey(noteField)] ?? line.note ?? "";

                const aiPending = line.isAiGenerated && !line.isVerified;
                // A free-hand line has no code, so its name stands in where the code names it.
                const lineName = line.itemCode || line.itemName;

                return (
                  <tr
                    key={isNew ? `new-${line.id}` : line.id}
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
                      {isNew ? (
                        <span className={`${NEW_BADGE} ml-2`}>
                          {t("bom.newLine")}
                        </span>
                      ) : null}
                      {line.itemId === null && !isNew ? (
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
                    <td
                      className={`${NUMBER_CELL} ${inSelection(rowIndex, 0) ? SELECTED_CELL : ""}`}
                      {...tdProps({ row: rowIndex, col: 0 })}
                    >
                      {editable ? (
                        <NumberInput
                          aria-label={t("bom.quantityOf", {
                            code: lineName,
                          })}
                          className={`w-28 text-right ${badCells.has(`${rowIndex}:0`) ? BAD_CELL : ""}`}
                          aria-invalid={
                            badCells.has(`${rowIndex}:0`) ||
                            failedKeys.has(draftKey(quantityField)) ||
                            undefined
                          }
                          value={quantity}
                          decimalScale={BOM_QUANTITY_DECIMALS}
                          allowNegative={false}
                          {...cellProps({ row: rowIndex, col: 0 })}
                          onChange={(event) => {
                            clearBad(rowIndex, 0);
                            setDraft(quantityField, event.target.value);
                          }}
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
                          {pricing && !isNew ? (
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
                    <td
                      className={`${CELL} ${inSelection(rowIndex, 1) ? SELECTED_CELL : ""}`}
                      {...tdProps({ row: rowIndex, col: 1 })}
                    >
                      {editable ? (
                        // A note joins the draft; the grid's Save stores it with the rest.
                        <input
                          aria-label={t("bom.noteOf", { code: lineName })}
                          className={`w-44 rounded-md border border-border-secondary bg-surface-primary px-2 py-1.5 text-sm ${badCells.has(`${rowIndex}:1`) ? BAD_CELL : ""}`}
                          aria-invalid={
                            badCells.has(`${rowIndex}:1`) ||
                            failedKeys.has(draftKey(noteField)) ||
                            undefined
                          }
                          value={note}
                          maxLength={ESTIMATE_NOTE_MAX}
                          {...cellProps({ row: rowIndex, col: 1 })}
                          onChange={(event) => {
                            clearBad(rowIndex, 1);
                            setDraft(noteField, event.target.value);
                          }}
                        />
                      ) : (
                        line.note || t("emptyValue")
                      )}
                    </td>
                    {editable && isNew ? <td className={CELL} /> : null}
                    {editable && !isNew ? (
                      <td className={CELL}>
                        <div className="flex items-center gap-2">
                          {aiPending ? (
                            <button
                              type="button"
                              className="cursor-pointer text-success-text"
                              aria-label={t("review.verifyLine", {
                                code: lineName,
                              })}
                              title={lockedTitle ?? t("review.verify")}
                              disabled={
                                lockedByDraft ||
                                (edits.verifyBomLine.isPending &&
                                  edits.verifyBomLine.variables === line.id)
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
                            title={lockedTitle}
                            disabled={lockedByDraft}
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
        {pasteReport ? (
          <p role="status" className="text-sm text-danger-text">
            {[
              pasteReport.skippedRows > 0
                ? t("bom.paste.skippedRows", { count: pasteReport.skippedRows })
                : null,
              pasteReport.invalid > 0
                ? t("bom.paste.invalidCells", { count: pasteReport.invalid })
                : null,
            ]
              .filter(Boolean)
              .join(" ")}
          </p>
        ) : null}
        {editable ? (
          <div className="flex flex-wrap items-end gap-3">
            <EstimateCodeCell panelId={panel.id} onAdd={editor.setDrafts} />
            <div className="max-w-md flex-1" title={lockedTitle}>
              <EstimateItemPicker
                disabled={edits.addBomLine.isPending || lockedByDraft}
                onPick={(item) =>
                  edits.addBomLine.mutate({
                    panelId: panel.id,
                    data: { itemId: item.id, quantity: 1 },
                  })
                }
              />
            </div>
            <EstimateFreeLineForm
              disabled={edits.addBomLine.isPending || lockedByDraft}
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
