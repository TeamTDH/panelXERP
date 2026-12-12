"use client";

import { Decimal } from "decimal.js";
import { useLocale, useTranslations } from "next-intl";
import React, { useEffect, useMemo, useRef, useState } from "react";

import { useAuth } from "@/kernel/core/auth/AuthContext";
import { Icon } from "@/kernel/core/components/ui/Icon";
import { LINE_TABLE_SCROLL_CLASS } from "@/kernel/core/components/ui/line-table-styles";
import { NumberInput } from "@/kernel/core/components/ui/NumberInput";
import { formatDate, formatNumber } from "@/kernel/core/lib/formatters";
import { toIntlLocale } from "@/kernel/i18n/locale";

import { ItemPermission } from "@plugins/catalog/item/permissions/item-permission.keys";
import { useStockAvailability } from "@plugins/inventory/stock/hooks/useStockAvailability";
import { StockPermission } from "@plugins/inventory/stock/permissions/stock-permission.keys";
import { EstimateCellMenu } from "@plugins/sales/estimate/components/EstimateCellMenu";
import { EstimateCodeCell } from "@plugins/sales/estimate/components/EstimateCodeCell";
import { EstimateColumnFilter } from "@plugins/sales/estimate/components/EstimateColumnFilter";
import { EstimateFreeLineForm } from "@plugins/sales/estimate/components/EstimateFreeLineForm";
import { EstimateItemPicker } from "@plugins/sales/estimate/components/EstimateItemPicker";
import { EstimateLineCodeCell } from "@plugins/sales/estimate/components/EstimateLineCodeCell";
import {
  BOM_QUANTITY_DECIMALS,
  ESTIMATE_NOTE_MAX,
  ESTIMATE_UNIT_COST_MAX,
  MONEY_DECIMALS,
} from "@plugins/sales/estimate/constants";
import {
  MAX_WIDTH,
  MIN_WIDTH,
  useColumnWidths,
} from "@plugins/sales/estimate/hooks/useColumnWidths";
import {
  CELL_COLOR_CLASS,
  CELL_COLOR_KEYS,
  CELL_COLOR_LABEL,
  type CellColor,
  type CellColorsDto,
} from "@plugins/sales/estimate/utils/cell-colors";
import {
  deleteKey,
  draftKey,
  identityKeys,
  lineWithDrafts,
  newLineIds,
  type DraftField,
  type Drafts,
} from "@plugins/sales/estimate/utils/estimate-drafts";
import {
  bomLineAmount,
  toDecimal,
} from "@plugins/sales/estimate/utils/estimate-totals";
import {
  parseCanonicalMoney,
  parseCanonicalQuantity,
  parseMoney,
  parseQuantity,
  parseTsv,
  quantityToClipboard,
  toTsv,
} from "@plugins/sales/estimate/utils/grid-clipboard";
import {
  distinctValues,
  filterRows,
  GRID_COLUMNS,
  hasActiveFilter,
  type ColumnFilters,
  type GridColumn,
} from "@plugins/sales/estimate/utils/grid-filter";

import type { EstimateEditor } from "@plugins/sales/estimate/hooks/useEstimateEditor";
import type {
  EstimateBomLine,
  EstimatePanel,
} from "@plugins/sales/estimate/types";

const CELL = "border-b border-border-secondary px-2 py-1.5 align-middle";
const HEAD =
  "relative overflow-hidden border-b border-border-secondary bg-surface-secondary px-2 py-2 text-left text-xs font-semibold uppercase text-text-tertiary";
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
/** Widths (px) of the columns the reader cannot resize. */
const STOCK_WIDTH = 100;
const PRICE_WIDTH = 130;
const ACTION_WIDTH = 80;
const REVIEW_WIDTH = 120;
/** One arrow-key step on a resize handle. */
const RESIZE_STEP = 10;
/** The server takes at most this many cells in one color request. */
const COLOR_REQUEST_MAX = 200;
const QUANTITY_COL = GRID_COLUMNS.indexOf("quantity");
const NOTE_COL = GRID_COLUMNS.indexOf("note");
/** Code, name, brand and unit can be selected and copied but not typed into or pasted over. */
const isIdentityCol = (col: number) => col < QUANTITY_COL;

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
  /** The `updatedAt` a review tick is made against; absent when the reader may not review. */
  reviewBase?: string;
  /**
   * The column filters of this panel. The page keeps them so they survive a change of tab; a
   * grid rendered without them keeps its own.
   */
  filters?: ColumnFilters;
  onFiltersChange?: (next: ColumnFilters) => void;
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
      // A free-hand line has no catalog item, so there is no stock to compare it with, and a
      // line marked for deletion needs nothing.
      // The item is the one the line is being relinked to, when it is.
      const { itemId } = lineWithDrafts(line, drafts);
      if (itemId === null || drafts[deleteKey(line.id)] === "1") continue;
      const need = toDecimal(
        drafts[`bom:${line.id}:quantity`] ?? line.quantity,
      ).mul(panelQuantity);
      required.set(itemId, (required.get(itemId) ?? new Decimal(0)).add(need));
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

export interface GridRow {
  line: EstimateBomLine;
  isNew: boolean;
}

/** The saved lines of a panel, then the lines typed or pasted in that Save has not stored yet. */
export function gridRows(panel: EstimatePanel, drafts: Drafts): GridRow[] {
  return [
    // A saved line shows its drafted identity, so every surface reads the same values.
    ...panel.bomLines.map((line) => ({
      line: lineWithDrafts(line, drafts),
      isNew: false,
    })),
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
}

/**
 * A saved row with an unsaved edit stays on screen under a filter: it is the row being typed in,
 * and Save would otherwise send changes the reader can no longer see.
 */
export function hasUnsavedEdit(drafts: Drafts, row: GridRow): boolean {
  return (
    !row.isNew &&
    (`bom:${row.line.id}:quantity` in drafts ||
      `bom:${row.line.id}:note` in drafts ||
      identityKeys(row.line.id).some((key) => key in drafts) ||
      `bom:${row.line.id}:unitCost` in drafts ||
      deleteKey(row.line.id) in drafts)
  );
}

/** A saved line marked for deletion: it stays on screen, struck through, until Save. */
export function isDeletedRow(drafts: Drafts, row: GridRow): boolean {
  return !row.isNew && drafts[deleteKey(row.line.id)] === "1";
}

/** Every catalog item of the revision, saved or typed in: one stock read covers all panels. */
export function revisionItemIds(
  panels: readonly EstimatePanel[],
  drafts: Drafts,
): number[] {
  return [
    ...panels.flatMap((entry) =>
      entry.bomLines.flatMap((line) => {
        const { itemId } = lineWithDrafts(line, drafts);
        return itemId === null ? [] : [itemId];
      }),
    ),
    // Unsaved new lines need their stock read too.
    ...Object.keys(drafts).flatMap((key) =>
      /^new:-\d+:itemId$/.test(key) && Number(drafts[key]) > 0
        ? [Number(drafts[key])]
        : [],
    ),
  ];
}

/** How much of an item the revision needs beyond what is available; never negative. */
export function shortageOf(
  required: ReadonlyMap<number, Decimal>,
  itemId: number,
  available: number,
): Decimal {
  return Decimal.max(
    0,
    (required.get(itemId) ?? new Decimal(0)).sub(available),
  );
}

/** The materials of one panel; each row's amount follows what is typed into it. */
export function EstimateBomGrid({
  panel,
  revisionPanels,
  editor,
  editable,
  pricing = false,
  reviewBase,
  filters: filtersProp,
  onFiltersChange,
}: EstimateBomGridProps) {
  const t = useTranslations("estimate");
  const locale = useLocale();
  const { can, user } = useAuth();
  const { widths, setWidth, resetWidth } = useColumnWidths(user?.id);
  // The drag in progress, so leaving the page mid-drag does not leave its listeners behind.
  const stopResizing = useRef<(() => void) | null>(null);
  useEffect(() => () => stopResizing.current?.(), []);
  const { drafts, setDraft, commit, edits, dirty, failedKeys } = editor;
  // Sales pricing a submitted revision: the grid is one column wide, the unit cost, and every
  // other column is a plain read-only cell. `editable` stays false, so nothing else is an input.
  const priceMode = pricing && !editable;
  const gridActive = editable || priceMode;
  const colCount = priceMode ? 1 : GRID_COLUMNS.length;
  const isIdentity = (col: number) => !priceMode && isIdentityCol(col);
  // Verifying and adding by dialog refetch the revision under the unsaved drafts.
  const lockedByDraft = dirty;
  const lockedTitle = lockedByDraft ? t("bom.lockedByDraft") : undefined;
  const [selection, setSelection] = useState<CellSelection | null>(null);
  const [pasteReport, setPasteReport] = useState<{
    skippedRows: number;
    invalid: number;
    identity: number;
    /** A paste or fill was refused because a filter hides rows. */
    blocked?: boolean;
  } | null>(null);
  // The context menu: where it opened and the cell it belongs to, which gets the focus back.
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    row: number;
    col: number;
  } | null>(null);
  // What the last coloring left out: cells of lines the server does not know yet.
  const [colorHint, setColorHint] = useState<{
    unsaved: number;
    nothingSent: boolean;
  } | null>(null);
  const [ownFilters, setOwnFilters] = useState<ColumnFilters>({});
  const filters = filtersProp ?? ownFilters;
  const filtersActive = hasActiveFilter(filters);
  const setColumnFilter = (
    column: GridColumn,
    next: readonly string[] | undefined,
  ) => {
    const updated = { ...filters };
    if (next === undefined) delete updated[column];
    else updated[column] = next;
    if (onFiltersChange) onFiltersChange(updated);
    else setOwnFilters(updated);
  };
  // Cells ("row:col") whose pasted text was refused; they keep what they held before.
  const [badCells, setBadCells] = useState<ReadonlySet<string>>(new Set());
  const dragging = useRef(false);
  const inputs = useRef(new Map<string, HTMLElement>());
  const quantityDigits = { maximumFractionDigits: BOM_QUANTITY_DECIMALS };
  const moneyDigits = { maximumFractionDigits: MONEY_DECIMALS };

  const showStock = can(StockPermission.availability);
  const canSeePrice = can(ItemPermission.referencePriceRead);
  // One read for the whole revision, so switching panel tabs reuses the cached answer.
  const itemIds = useMemo(
    () => revisionItemIds(revisionPanels, drafts),
    [revisionPanels, drafts],
  );
  const stock = useStockAvailability(itemIds, showStock);
  const required = requiredByItem(revisionPanels, drafts);
  const columnCount =
    7 + (canSeePrice ? 2 : 0) + (showStock ? 3 : 0) + (editable ? 1 : 0);

  const allRows = gridRows(panel, drafts);
  // Every index below (selection, paste, copy) counts the rows the filters let through.
  const rows = filterRows(allRows, filters, (row) =>
    hasUnsavedEdit(drafts, row),
  );
  // A changed filter moves the rows under the selection and the marks, so they are dropped.
  const filterSignature = JSON.stringify(filters);
  const [seenSignature, setSeenSignature] = useState(filterSignature);
  if (seenSignature !== filterSignature) {
    setSeenSignature(filterSignature);
    setSelection(null);
    setBadCells(new Set());
    setPasteReport(null);
  }

  const focusCell = ({ row, col }: CellPosition) => {
    const cell = inputs.current.get(`${row}:${col}`);
    cell?.focus();
    if (cell instanceof HTMLInputElement) cell.select();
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
    col: Math.min(Math.max(col, 0), colCount - 1),
  });
  /** Pricing takes a cost for a saved line only; a line not stored yet has no cost to set. */
  const skipsNewRow = (row: number) => priceMode && rows[row].isNew;
  const isDeletedAt = (row: number) =>
    rows[row] !== undefined && isDeletedRow(drafts, rows[row]);
  /** The draft field a column holds: the unit cost when pricing, else the quantity or the note. */
  const draftFieldAt = (col: number): "unitCost" | "quantity" | "note" => {
    if (priceMode) return "unitCost";
    return col === QUANTITY_COL ? "quantity" : "note";
  };
  /** The draft entry behind an editable cell: a quantity or a note of a saved or new line. */
  const fieldAt = (row: number, col: number): DraftField => ({
    kind: rows[row].isNew ? "new" : "bom",
    id: rows[row].line.id,
    field: draftFieldAt(col),
  });
  const valueAt = (row: number, col: number): string => {
    const { line } = rows[row];
    if (priceMode) {
      return drafts[draftKey(fieldAt(row, col))] ?? String(line.unitCost ?? 0);
    }
    if (isIdentityCol(col)) {
      return (
        line[
          GRID_COLUMNS[col] as
            "itemCode" | "itemName" | "itemBrand" | "itemUnit"
        ] ?? ""
      );
    }
    return (
      drafts[draftKey(fieldAt(row, col))] ??
      (col === QUANTITY_COL ? String(line.quantity) : (line.note ?? ""))
    );
  };
  /** The entry a text would make, or `null` when the cell refuses it. */
  const entryFor = (col: number, text: string, stored = false) => {
    if (priceMode) {
      const cost = stored ? parseCanonicalMoney(text) : parseMoney(text);
      return cost === null ? null : String(cost);
    }
    if (col === QUANTITY_COL) {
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
    left: Math.min(range.anchor.col, range.focus.col, colCount - 1),
    right: Math.min(Math.max(range.anchor.col, range.focus.col), colCount - 1),
  });

  /** Writes `text` into every cell of the selection's column cells; one undo step. */
  const fillSelection = (source: CellPosition) => {
    if (!selection) return;
    const { top, bottom } = bounds(selection);
    if (isIdentity(source.col)) {
      // Code, name, brand and unit are not filled: say how many cells were left alone.
      setBadCells(new Set());
      setPasteReport({
        skippedRows: 0,
        invalid: 0,
        identity: bottom - top + 1,
      });
      return;
    }
    const text = valueAt(source.row, source.col);
    const entries: Record<string, string> = {};
    const refused = new Set<string>();
    for (let row = top; row <= bottom; row += 1) {
      if (isDeletedAt(row) || skipsNewRow(row)) continue;
      const entry = entryFor(source.col, text, true);
      if (entry === null) refused.add(`${row}:${source.col}`);
      else entries[draftKey(fieldAt(row, source.col))] = entry;
    }
    if (Object.keys(entries).length > 0) editor.setDrafts(entries);
    setBadCells(refused);
    setPasteReport(
      refused.size > 0
        ? { skippedRows: 0, invalid: refused.size, identity: 0 }
        : null,
    );
  };

  const isCellInput = (target: EventTarget) =>
    target instanceof HTMLElement && target.dataset.gridCell !== undefined;

  /** A filter hides rows, so a paste or fill could land on the wrong ones: refuse and say why. */
  const refuseWhileFiltered = () =>
    setPasteReport({ skippedRows: 0, invalid: 0, identity: 0, blocked: true });

  const onPaste = (event: React.ClipboardEvent) => {
    if (gridActive && filtersActive && isCellInput(event.target)) {
      // Not even the browser's own paste into a cell: that would reach the draft by onChange.
      event.preventDefault();
      refuseWhileFiltered();
      return;
    }
    // Only a grid cell takes a paste; the unit cost field keeps its own.
    if (!gridActive || !selection || rows.length === 0) return;
    if (!isCellInput(event.target)) return;
    const text = event.clipboardData.getData("text/plain");
    const pasted = parseTsv(text);
    if (pasted.length === 0) return;

    const { top, bottom, left, right } = bounds(selection);
    const single = pasted.length === 1 && pasted[0].length === 1;
    const oneCell = bottom === top && right === left;
    // One piece of text into one note is an ordinary paste at the caret.
    if (single && oneCell && left === NOTE_COL) return;
    event.preventDefault();
    const entries: Record<string, string> = {};
    const refused = new Set<string>();
    let skippedIdentity = 0;
    const put = (row: number, col: number, cell: string) => {
      // A line marked for deletion keeps its place in the block but takes nothing.
      if (isDeletedAt(row) || skipsNewRow(row)) return;
      if (isIdentity(col)) {
        skippedIdentity += 1;
        return;
      }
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
          if (col < colCount) put(row, col, cell);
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
      skippedRows > 0 || refused.size > 0 || skippedIdentity > 0
        ? { skippedRows, invalid: refused.size, identity: skippedIdentity }
        : null,
    );
  };

  /** The selected block as tab-separated text, the way a copy and the menu's Copy put it. */
  const selectionTsv = (range: {
    top: number;
    bottom: number;
    left: number;
    right: number;
  }) => {
    const block: string[][] = [];
    for (let row = range.top; row <= range.bottom; row += 1) {
      const cells: string[] = [];
      for (let col = range.left; col <= range.right; col += 1) {
        const value = valueAt(row, col);
        cells.push(
          priceMode || col === QUANTITY_COL
            ? quantityToClipboard(value)
            : value,
        );
      }
      block.push(cells);
    }
    return toTsv(block);
  };

  const onCopy = (event: React.ClipboardEvent) => {
    if (!gridActive || !selection || !isCellInput(event.target)) return;
    const target = event.target as HTMLElement;
    const { top, bottom, left, right } = bounds(selection);
    // Part of the text of one cell, picked with the mouse, is a plain copy of that text. The
    // whole text selected (as moving into a cell does) is not: it is the cell, or the block.
    const partial =
      target instanceof HTMLInputElement &&
      target.selectionStart !== null &&
      target.selectionStart !== target.selectionEnd &&
      !(
        target.selectionStart === 0 &&
        target.selectionEnd === target.value.length
      );
    if (partial && top === bottom && left === right) return;
    event.clipboardData.setData("text/plain", selectionTsv(bounds(selection)));
    event.preventDefault();
  };

  const inSelection = (row: number, col: number) =>
    selectionHolds(selection, row, col);

  const onCellKeyDown = (
    event: React.KeyboardEvent<HTMLElement>,
    here: CellPosition,
  ) => {
    // Shift grows the selection from its moving end; a plain key moves from the active cell.
    const from = event.shiftKey ? (selection?.focus ?? here) : here;
    const input = event.currentTarget;
    // A code, name, brand or unit cell has no caret: its edges are always reached.
    const typed = input instanceof HTMLInputElement;
    const atStart = !typed || (input.selectionStart ?? 0) === 0;
    const atEnd = !typed || (input.selectionEnd ?? 0) >= input.value.length;
    const step = (dRow: number, dCol: number) => {
      const next = clamp({ row: from.row + dRow, col: from.col + dCol });
      if (event.shiftKey && event.key !== "Enter") extend(here, next);
      else place(next);
    };
    // Enter that commits an IME word (Vietnamese Telex) must not leave the cell.
    if (event.nativeEvent.isComposing) return;
    // The menu key and Shift+F10 open the menu of the active cell, below it.
    if (
      event.key === "ContextMenu" ||
      (event.shiftKey && event.key === "F10")
    ) {
      event.preventDefault();
      const box = event.currentTarget.getBoundingClientRect();
      openMenuAt(here, box.left, box.bottom);
      return;
    }
    // Ctrl+Enter fills the selected cells of this column with the value of this one.
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      if (filtersActive) refuseWhileFiltered();
      else fillSelection(here);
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
        const index = here.row * colCount + here.col;
        const target = index + (event.shiftKey ? -1 : 1);
        // Off either end Tab leaves the grid as it always did.
        if (target < 0 || target >= rows.length * colCount) break;
        event.preventDefault();
        place({
          row: Math.floor(target / colCount),
          col: target % colCount,
        });
        break;
      }
      default:
    }
  };
  /** The mouse handlers and ref that make one input a selectable cell. */
  const cellProps = (position: CellPosition) => ({
    "data-grid-cell": "",
    ref: (element: HTMLElement | null) => {
      const key = `${position.row}:${position.col}`;
      if (element) inputs.current.set(key, element);
      else inputs.current.delete(key);
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLElement>) =>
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
      // A right click inside the selection keeps it for the menu; outside, it selects that cell.
      // Any other button than the main one starts no drag.
      if (event.button !== 0) {
        if (event.button === 2 && !inSelection(position.row, position.col)) {
          setSelection({ anchor: position, focus: position });
        }
        return;
      }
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
    onContextMenu: (event: React.MouseEvent) => {
      if (!editable) return;
      event.preventDefault();
      openMenuAt(position, event.clientX, event.clientY);
    },
  });

  const totalWidth =
    widths.itemCode +
    widths.itemName +
    widths.itemBrand +
    widths.itemUnit +
    widths.quantity +
    widths.note +
    REVIEW_WIDTH +
    (showStock ? STOCK_WIDTH * STOCK_COLUMNS.length : 0) +
    (canSeePrice ? PRICE_WIDTH * 2 : 0) +
    (editable ? ACTION_WIDTH : 0);

  /** Drags a column edge: the width follows the mouse until the button is released. */
  const startResize = (column: GridColumn, event: React.MouseEvent) => {
    // Only the main button drags: a right click opens a menu that never reports its release.
    if (event.button !== 0) return;
    event.preventDefault();
    stopResizing.current?.();
    const startX = event.clientX;
    const startWidth = widths[column];
    const move = (moved: MouseEvent) =>
      setWidth(column, startWidth + moved.clientX - startX);
    const stop = () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", stop);
      stopResizing.current = null;
    };
    stopResizing.current = stop;
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", stop);
  };
  /** The grip on the right edge of a header: mouse drag, arrow keys, double click for default. */
  const resizeHandle = (column: GridColumn, label: string) => (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={t("bom.resize.label", { column: label })}
      aria-valuemin={MIN_WIDTH}
      aria-valuemax={MAX_WIDTH}
      aria-valuenow={widths[column]}
      tabIndex={0}
      className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-border-secondary focus:bg-border-secondary focus:outline-none"
      onMouseDown={(event) => startResize(column, event)}
      onDoubleClick={() => resetWidth(column)}
      onKeyDown={(event) => {
        if (event.key === "ArrowRight") {
          event.preventDefault();
          setWidth(column, widths[column] + RESIZE_STEP);
        } else if (event.key === "ArrowLeft") {
          event.preventDefault();
          setWidth(column, widths[column] - RESIZE_STEP);
        }
      }}
    />
  );

  /** The filter button of a header; its list holds the saved values of the whole panel. */
  const columnFilter = (column: GridColumn, label: string) => (
    <EstimateColumnFilter
      label={label}
      values={distinctValues(
        panel.bomLines.map((line) => lineWithDrafts(line, drafts)),
        column,
      )}
      selected={filters[column]}
      onChange={(next) => setColumnFilter(column, next)}
    />
  );

  const openMenuAt = (position: CellPosition, x: number, y: number) => {
    if (!editable) return;
    if (!inSelection(position.row, position.col)) {
      setSelection({ anchor: position, focus: position });
    }
    setMenu({ x, y, row: position.row, col: position.col });
  };
  const closeMenu = (restoreFocus: boolean) => {
    if (restoreFocus && menu) focusCell({ row: menu.row, col: menu.col });
    setMenu(null);
  };

  /**
   * The one way to delete lines, for the row button and for the menu: saved lines are marked for
   * deletion and lines not saved yet leave the draft, as one undo step. Nothing reaches the
   * server until Save, so there is no confirmation and no lock.
   */
  const requestRemove = (targets: readonly GridRow[]) => {
    const marks: Record<string, string> = {};
    const gone: string[] = [];
    for (const row of targets) {
      if (row.isNew) {
        gone.push(
          ...Object.keys(drafts).filter((key) =>
            key.startsWith(`new:${row.line.id}:`),
          ),
        );
      } else if (!isDeletedRow(drafts, row)) {
        marks[deleteKey(row.line.id)] = "1";
      }
    }
    if (gone.length === 0 && Object.keys(marks).length === 0) return;
    editor.removeDrafts(gone, marks);
    // The rows under the selection and the marks have moved or gone.
    setSelection(null);
    setBadCells(new Set());
    setPasteReport(null);
  };

  /** Fills each selected Quantity and Note column down from its top cell, as one undo step. */
  const fillDown = () => {
    if (!selection || filtersActive) return;
    const { top, bottom, left, right } = bounds(selection);
    if (bottom === top) return;
    const entries: Record<string, string> = {};
    const refused = new Set<string>();
    let identity = 0;
    for (let col = left; col <= right; col += 1) {
      if (isIdentityCol(col)) {
        identity += bottom - top;
        continue;
      }
      const text = valueAt(top, col);
      for (let row = top + 1; row <= bottom; row += 1) {
        if (isDeletedAt(row)) continue;
        const entry = entryFor(col, text, true);
        if (entry === null) refused.add(`${row}:${col}`);
        else entries[draftKey(fieldAt(row, col))] = entry;
      }
    }
    if (Object.keys(entries).length > 0) editor.setDrafts(entries);
    setBadCells(refused);
    setPasteReport(
      refused.size > 0 || identity > 0
        ? { skippedRows: 0, invalid: refused.size, identity }
        : null,
    );
  };

  /** The color a saved line gives to a cell; a line not saved yet has none. */
  const colorAt = (row: number, col: number): CellColor | undefined => {
    const entry = rows[row];
    if (!entry || entry.isNew) return undefined;
    const color = entry.line.cellColors?.[GRID_COLUMNS[col]];
    return CELL_COLOR_KEYS.find((key) => key === color);
  };
  /**
   * The background of a cell. A colored cell keeps its color while selected and shows the
   * selection as a ring, or the reader could not see the color they just gave until they selected
   * something else.
   */
  const cellBackground = (row: number, col: number) => {
    const color = colorAt(row, col);
    // Pricing selects only the cost cell, which paints itself: column 0 here is the code.
    if (priceMode || !inSelection(row, col)) {
      return color ? CELL_COLOR_CLASS[color] : "";
    }
    return color
      ? `${CELL_COLOR_CLASS[color]} ring-2 ring-inset ring-info-text`
      : SELECTED_CELL;
  };

  /** Colors, or with `null` clears, the selected cells of saved lines; the rest are reported. */
  const colorSelection = async (color: CellColor | null) => {
    if (!selection) return;
    const { top, bottom, left, right } = bounds(selection);
    const changes: CellColorsDto["changes"] = [];
    let unsaved = 0;
    for (let row = top; row <= bottom; row += 1) {
      // A line about to go is not worth coloring.
      if (isDeletedAt(row)) continue;
      for (let col = left; col <= right; col += 1) {
        if (rows[row].isNew) unsaved += 1;
        else {
          changes.push({
            lineId: rows[row].line.id,
            column: GRID_COLUMNS[col],
            color,
          });
        }
      }
    }
    setColorHint(
      unsaved > 0 ? { unsaved, nothingSent: changes.length === 0 } : null,
    );
    // One request holds a bounded number of cells; a refusal stops the rest, and the mutation's
    // own feedback tells the reader why.
    for (let start = 0; start < changes.length; start += COLOR_REQUEST_MAX) {
      try {
        await edits.saveCellColors.mutateAsync({
          changes: changes.slice(start, start + COLOR_REQUEST_MAX),
        });
      } catch {
        return;
      }
    }
  };

  /** The entries of the context menu for the cell at `row`; each refusal is worked out now. */
  const menuSections = () => {
    const range = selection ? bounds(selection) : null;
    const hasSavedRow =
      range !== null &&
      rows.slice(range.top, range.bottom + 1).some((entry) => !entry.isNew);
    let fillRefusal: string | undefined;
    if (filtersActive) fillRefusal = t("bom.filter.pasteDisabled");
    else if (!range || range.top === range.bottom) {
      fillRefusal = t("bom.menu.fillNeedsRows");
    } else if (range.right < QUANTITY_COL) {
      fillRefusal = t("bom.menu.fillIdentity");
    }
    return [
      {
        key: "edit",
        items: [
          {
            key: "copy",
            label: t("bom.menu.copy"),
            onSelect: () => {
              if (!range) return;
              // Without clipboard access (an insecure page) there is nothing to do.
              void navigator.clipboard
                ?.writeText(selectionTsv(range))
                .catch(() => undefined);
            },
          },
          {
            key: "fillDown",
            label: t("bom.menu.fillDown"),
            disabled: fillRefusal !== undefined,
            reason: fillRefusal,
            onSelect: fillDown,
          },
        ],
      },
      {
        key: "colors",
        label: t("bom.menu.color"),
        items: [
          ...CELL_COLOR_KEYS.map((color) => ({
            key: color,
            label: t(CELL_COLOR_LABEL[color]),
            swatchClass: CELL_COLOR_CLASS[color],
            disabled: !hasSavedRow,
            reason: hasSavedRow ? undefined : t("bom.color.saveFirst"),
            onSelect: () => void colorSelection(color),
          })),
          {
            key: "clear",
            label: t("bom.color.clear"),
            disabled: !hasSavedRow,
            reason: hasSavedRow ? undefined : t("bom.color.saveFirst"),
            onSelect: () => void colorSelection(null),
          },
        ],
      },
      {
        key: "row",
        items: [
          {
            key: "delete",
            label: t("bom.menu.delete"),
            onSelect: () => {
              if (range) requestRemove(rows.slice(range.top, range.bottom + 1));
            },
          },
        ],
      },
    ];
  };

  /** A code, name, brand or unit cell: selectable and copyable, focusable for the keyboard. */
  // `withInput`: the cell holds an input that is the grid cell, so the td is not focusable itself.
  const identityProps = (row: number, col: number, withInput = false) => {
    const base = { "data-cell-color": colorAt(row, col) };
    if (!editable) return base;
    if (withInput) return { ...base, ...tdProps({ row, col }) };
    return {
      ...base,
      tabIndex: 0,
      ...cellProps({ row, col }),
      ...tdProps({ row, col }),
    };
  };

  /** The text field of the name, brand or unit of a free line, kept in the draft until Save. */
  const identityInput = (
    line: EstimateBomLine,
    field: "itemName" | "itemBrand" | "itemUnit",
    col: number,
    rowIndex: number,
    labelKey: "nameOf" | "brandOf" | "unitOf",
    name: string,
  ) => {
    const key = draftKey({ kind: "bom", id: line.id, field });
    const value = line[field] ?? "";
    const empty = field !== "itemBrand" && value.trim() === "";
    return (
      <input
        type="text"
        aria-label={t(`bom.${labelKey}`, { code: name })}
        aria-invalid={empty || failedKeys.has(key) || undefined}
        className={`w-full min-w-20 rounded-md border bg-surface-primary px-2 py-1 text-sm ${empty || failedKeys.has(key) ? "border-danger-text" : "border-border-secondary"}`}
        value={value}
        onChange={(event) =>
          setDraft({ kind: "bom", id: line.id, field }, event.target.value)
        }
        {...cellProps({ row: rowIndex, col })}
      />
    );
  };
  const identityClass = (row: number, col: number, extra = "") =>
    [
      CELL,
      extra,
      editable
        ? "outline-none focus:ring-2 focus:ring-inset focus:ring-info-text"
        : "",
      cellBackground(row, col),
    ]
      .filter(Boolean)
      .join(" ");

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
    const short = shortageOf(required, line.itemId, row.available);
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
        {/* The slot is always there: a bar that appeared on the first click would push the table
            down under the mouse and move a drag onto the row above. */}
        {editable ? (
          <div data-testid="color-bar-slot" className="min-h-6">
            {selection ? (
              <div
                role="group"
                aria-label={t("bom.color.label")}
                className="flex flex-wrap items-center gap-2 text-sm"
              >
                <span className="text-text-secondary">
                  {t("bom.color.label")}
                </span>
                {CELL_COLOR_KEYS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={t(CELL_COLOR_LABEL[color])}
                    title={t(CELL_COLOR_LABEL[color])}
                    className={`h-6 w-6 cursor-pointer rounded border border-border-secondary ${CELL_COLOR_CLASS[color]}`}
                    onClick={() => void colorSelection(color)}
                  />
                ))}
                <button
                  type="button"
                  className="cursor-pointer text-brand"
                  onClick={() => void colorSelection(null)}
                >
                  {t("bom.color.clear")}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
        {editable && colorHint ? (
          <p
            data-testid="color-hint"
            aria-live="polite"
            className="text-sm text-text-secondary"
          >
            {colorHint.nothingSent
              ? t("bom.color.saveFirst")
              : t("bom.color.unsavedSkipped", { count: colorHint.unsaved })}
          </p>
        ) : null}
        <div className={LINE_TABLE_SCROLL_CLASS}>
          <table
            // A drag across the cells selects cells, not the page text under them (the inputs keep
            // their own caret and selection).
            className={`border-separate border-spacing-0 text-sm ${gridActive ? "select-none" : ""}`}
            style={{ tableLayout: "fixed", width: totalWidth }}
            onPaste={onPaste}
            onCopy={onCopy}
            onMouseUp={() => {
              dragging.current = false;
            }}
            onMouseLeave={() => {
              dragging.current = false;
            }}
          >
            <colgroup>
              <col style={{ width: REVIEW_WIDTH }} />
              {(
                [
                  "itemCode",
                  "itemName",
                  "itemBrand",
                  "itemUnit",
                  "quantity",
                ] as const
              ).map((column) => (
                <col
                  key={column}
                  data-column={column}
                  style={{ width: widths[column] }}
                />
              ))}
              {showStock
                ? STOCK_COLUMNS.map((column) => (
                    <col key={column} style={{ width: STOCK_WIDTH }} />
                  ))
                : null}
              {canSeePrice ? (
                <>
                  <col style={{ width: PRICE_WIDTH }} />
                  <col style={{ width: PRICE_WIDTH }} />
                </>
              ) : null}
              <col data-column="note" style={{ width: widths.note }} />
              {editable ? <col style={{ width: ACTION_WIDTH }} /> : null}
            </colgroup>
            <thead>
              <tr>
                <th className={HEAD}>{t("review.checked")}</th>
                <th className={HEAD}>
                  {t("bom.code")}
                  {columnFilter("itemCode", t("bom.code"))}
                  {resizeHandle("itemCode", t("bom.code"))}
                </th>
                <th className={HEAD}>
                  {t("bom.name")}
                  {columnFilter("itemName", t("bom.name"))}
                  {resizeHandle("itemName", t("bom.name"))}
                </th>
                <th className={HEAD}>
                  {t("bom.brand")}
                  {columnFilter("itemBrand", t("bom.brand"))}
                  {resizeHandle("itemBrand", t("bom.brand"))}
                </th>
                <th className={HEAD}>
                  {t("bom.unit")}
                  {columnFilter("itemUnit", t("bom.unit"))}
                  {resizeHandle("itemUnit", t("bom.unit"))}
                </th>
                <th className={`${HEAD} text-right`}>
                  {t("bom.quantity")}
                  {columnFilter("quantity", t("bom.quantity"))}
                  {resizeHandle("quantity", t("bom.quantity"))}
                </th>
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
                <th className={HEAD}>
                  {t("bom.note")}
                  {columnFilter("note", t("bom.note"))}
                  {resizeHandle("note", t("bom.note"))}
                </th>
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
                    {allRows.length === 0
                      ? t("bom.empty")
                      : t("bom.filter.noRows")}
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
                // A line being relinked is priced by its new item: the price typed over it is not kept.
                const relinking = `bom:${line.id}:itemId` in drafts;
                const identityChanged =
                  !isNew && identityKeys(line.id).some((key) => key in drafts);
                const unitCost =
                  isNew || relinking
                    ? (line.unitCost ?? 0)
                    : (drafts[draftKey(unitCostField)] ?? line.unitCost ?? 0);
                const note = drafts[draftKey(noteField)] ?? line.note ?? "";

                const aiPending = line.isAiGenerated && !line.isVerified;
                const deleted = isDeletedRow(drafts, rows[rowIndex]);
                // A free-hand line has no code, so its name stands in where the code names it.
                const lineName = line.itemCode || line.itemName;
                // A saved row that is not marked for deletion takes the identity by hand: the
                // code relinks it, and a free line's name, brand and unit are typed.
                const editIdentity = editable && !isNew && !deleted;
                const editText = editIdentity && line.itemId === null;
                const saved = panel.bomLines.find(
                  (entry) => entry.id === line.id,
                );

                return (
                  <tr
                    key={isNew ? `new-${line.id}` : line.id}
                    className={
                      [
                        aiPending ? "bg-warning-bg" : "",
                        deleted ? "line-through opacity-60" : "",
                      ]
                        .filter(Boolean)
                        .join(" ") || undefined
                    }
                    data-ai-unverified={aiPending ? "true" : undefined}
                    data-deleted={deleted ? "true" : undefined}
                    data-identity-changed={identityChanged ? "true" : undefined}
                  >
                    <td className={CELL}>
                      {isNew ? null : (
                        <label className="flex items-start gap-2">
                          <input
                            type="checkbox"
                            className="mt-0.5"
                            aria-label={t("review.checkedLine", {
                              code: lineName,
                            })}
                            title={reviewBase ? lockedTitle : undefined}
                            checked={Boolean(line.reviewedAt)}
                            disabled={
                              !reviewBase ||
                              lockedByDraft ||
                              deleted ||
                              edits.reviewBomLine.isPending
                            }
                            onChange={(event) =>
                              reviewBase &&
                              edits.reviewBomLine.mutate({
                                lineId: line.id,
                                data: {
                                  reviewed: event.target.checked,
                                  baseUpdatedAt: reviewBase,
                                },
                              })
                            }
                          />
                          {line.reviewedAt ? (
                            <span
                              className="text-xs text-text-secondary"
                              title={new Date(line.reviewedAt).toLocaleString(
                                toIntlLocale(locale),
                              )}
                            >
                              <span className="block">
                                {line.reviewedByName}
                              </span>
                              <span className="block">
                                {formatDate(line.reviewedAt, locale)}
                              </span>
                            </span>
                          ) : null}
                        </label>
                      )}
                    </td>
                    <td
                      className={identityClass(rowIndex, 0, "font-mono")}
                      data-testid={`bom-code-${line.id}`}
                      title={
                        identityChanged ? t("bom.identityChanged") : undefined
                      }
                      {...identityProps(rowIndex, 0, editIdentity)}
                    >
                      {editIdentity ? (
                        <EstimateLineCodeCell
                          lineId={line.id}
                          savedItemId={saved?.itemId ?? null}
                          savedCode={saved?.itemCode ?? ""}
                          editor={editor}
                          canSeePrice={canSeePrice}
                          label={t("bom.codeOf", {
                            code: saved?.itemCode || saved?.itemName || "",
                          })}
                          unknownText={t("bom.unknownCode")}
                          cell={cellProps({ row: rowIndex, col: 0 })}
                        />
                      ) : (
                        line.itemCode || t("emptyValue")
                      )}
                    </td>
                    <td
                      className={identityClass(rowIndex, 1)}
                      data-testid={`bom-name-${line.id}`}
                      {...identityProps(rowIndex, 1, editText)}
                    >
                      {editText
                        ? identityInput(
                            line,
                            "itemName",
                            1,
                            rowIndex,
                            "nameOf",
                            saved?.itemName ?? "",
                          )
                        : line.itemName}
                      {isNew ? (
                        <span className={`${NEW_BADGE} ml-2`}>
                          {t("bom.newLine")}
                        </span>
                      ) : null}
                      {deleted ? (
                        <span className={`${NEW_BADGE} ml-2`}>
                          {t("bom.deleted")}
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
                    <td
                      className={identityClass(rowIndex, 2)}
                      data-testid={`bom-brand-${line.id}`}
                      {...identityProps(rowIndex, 2, editText)}
                    >
                      {editText
                        ? identityInput(
                            line,
                            "itemBrand",
                            2,
                            rowIndex,
                            "brandOf",
                            saved?.itemName ?? "",
                          )
                        : line.itemBrand || t("emptyValue")}
                    </td>
                    <td
                      className={identityClass(rowIndex, 3)}
                      data-testid={`bom-unit-${line.id}`}
                      {...identityProps(rowIndex, 3, editText)}
                    >
                      {editText
                        ? identityInput(
                            line,
                            "itemUnit",
                            3,
                            rowIndex,
                            "unitOf",
                            saved?.itemName ?? "",
                          )
                        : line.itemUnit}
                    </td>
                    <td
                      className={`${NUMBER_CELL} ${cellBackground(rowIndex, QUANTITY_COL)}`}
                      data-cell-color={colorAt(rowIndex, QUANTITY_COL)}
                      {...(priceMode
                        ? {}
                        : tdProps({ row: rowIndex, col: QUANTITY_COL }))}
                    >
                      {editable ? (
                        <NumberInput
                          aria-label={t("bom.quantityOf", {
                            code: lineName,
                          })}
                          className={`w-28 text-right ${badCells.has(`${rowIndex}:${QUANTITY_COL}`) ? BAD_CELL : ""}`}
                          aria-invalid={
                            badCells.has(`${rowIndex}:${QUANTITY_COL}`) ||
                            failedKeys.has(draftKey(quantityField)) ||
                            undefined
                          }
                          value={quantity}
                          readOnly={deleted}
                          decimalScale={BOM_QUANTITY_DECIMALS}
                          allowNegative={false}
                          {...cellProps({ row: rowIndex, col: QUANTITY_COL })}
                          onChange={(event) => {
                            clearBad(rowIndex, QUANTITY_COL);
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
                        <td
                          className={`${NUMBER_CELL} ${priceMode && inSelection(rowIndex, 0) ? SELECTED_CELL : ""}`}
                          {...(priceMode
                            ? tdProps({ row: rowIndex, col: 0 })
                            : {})}
                        >
                          {pricing && !isNew ? (
                            <NumberInput
                              aria-label={t("bom.unitCostOf", {
                                code: lineName,
                              })}
                              className={`w-32 text-right ${badCells.has(`${rowIndex}:0`) ? BAD_CELL : ""}`}
                              value={unitCost}
                              readOnly={deleted || relinking}
                              aria-invalid={
                                badCells.has(`${rowIndex}:0`) ||
                                failedKeys.has(draftKey(unitCostField)) ||
                                undefined
                              }
                              decimalScale={MONEY_DECIMALS}
                              allowNegative={false}
                              max={ESTIMATE_UNIT_COST_MAX}
                              {...(priceMode
                                ? cellProps({ row: rowIndex, col: 0 })
                                : {})}
                              onChange={(event) => {
                                if (priceMode) clearBad(rowIndex, 0);
                                setDraft(unitCostField, event.target.value);
                              }}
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
                      className={`${CELL} ${cellBackground(rowIndex, NOTE_COL)}`}
                      data-cell-color={colorAt(rowIndex, NOTE_COL)}
                      {...(priceMode
                        ? {}
                        : tdProps({ row: rowIndex, col: NOTE_COL }))}
                    >
                      {editable ? (
                        // A note joins the draft; the grid's Save stores it with the rest.
                        <input
                          aria-label={t("bom.noteOf", { code: lineName })}
                          className={`w-44 rounded-md border border-border-secondary bg-surface-primary px-2 py-1.5 text-sm ${badCells.has(`${rowIndex}:${NOTE_COL}`) ? BAD_CELL : ""}`}
                          aria-invalid={
                            badCells.has(`${rowIndex}:${NOTE_COL}`) ||
                            failedKeys.has(draftKey(noteField)) ||
                            undefined
                          }
                          value={note}
                          readOnly={deleted}
                          maxLength={ESTIMATE_NOTE_MAX}
                          {...cellProps({ row: rowIndex, col: NOTE_COL })}
                          onChange={(event) => {
                            clearBad(rowIndex, NOTE_COL);
                            setDraft(noteField, event.target.value);
                          }}
                        />
                      ) : (
                        line.note || t("emptyValue")
                      )}
                    </td>
                    {editable && isNew ? (
                      <td className={CELL}>
                        <button
                          type="button"
                          className="cursor-pointer text-danger-text"
                          aria-label={t("bom.removeLine", { code: lineName })}
                          onClick={() => requestRemove([{ line, isNew }])}
                        >
                          <Icon name="trash" size={16} />
                        </button>
                      </td>
                    ) : null}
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
                                deleted ||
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
                            disabled={deleted}
                            onClick={() => requestRemove([{ line, isNew }])}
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
              pasteReport.identity > 0
                ? t("bom.paste.skippedIdentity", {
                    count: pasteReport.identity,
                  })
                : null,
              pasteReport.blocked ? t("bom.filter.pasteDisabled") : null,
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
      {menu && selection ? (
        <EstimateCellMenu
          x={menu.x}
          y={menu.y}
          label={t("bom.menu.label")}
          onClose={closeMenu}
          sections={menuSections()}
        />
      ) : null}
    </>
  );
}
