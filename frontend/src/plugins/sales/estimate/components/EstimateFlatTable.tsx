"use client";

import { useTranslations } from "next-intl";
import React, { useMemo } from "react";

import { useAuth } from "@/kernel/core/auth/AuthContext";
import { LINE_TABLE_SCROLL_CLASS } from "@/kernel/core/components/ui/line-table-styles";
import { formatNumber } from "@/kernel/core/lib/formatters";

import { ItemPermission } from "@plugins/catalog/item/permissions/item-permission.keys";
import { useStockAvailability } from "@plugins/inventory/stock/hooks/useStockAvailability";
import { StockPermission } from "@plugins/inventory/stock/permissions/stock-permission.keys";
import { EstimateColumnFilter } from "@plugins/sales/estimate/components/EstimateColumnFilter";
import {
  BOM_QUANTITY_DECIMALS,
  MONEY_DECIMALS,
} from "@plugins/sales/estimate/constants";
import {
  CELL_COLOR_CLASS,
  CELL_COLOR_KEYS,
  type CellColor,
} from "@plugins/sales/estimate/utils/cell-colors";
import {
  draftKey,
  lineWithDrafts,
  type Drafts,
} from "@plugins/sales/estimate/utils/estimate-drafts";
import { bomLineAmount } from "@plugins/sales/estimate/utils/estimate-totals";
import {
  distinctValues,
  filterRows,
  type ColumnFilters,
  type GridColumn,
} from "@plugins/sales/estimate/utils/grid-filter";

import {
  gridRows,
  hasUnsavedEdit,
  isDeletedRow,
  requiredByItem,
  revisionItemIds,
  shortageOf,
  type GridRow,
} from "./EstimateBomGrid";

import type { EstimatePanel } from "@plugins/sales/estimate/types";

const CELL = "border-b border-border-secondary px-2 py-1.5 align-middle";
const HEAD =
  "relative border-b border-border-secondary bg-surface-secondary px-2 py-2 text-left text-xs font-semibold uppercase text-text-tertiary";
const NUMBER_CELL = `${CELL} text-right tabular-nums`;
const NEW_BADGE =
  "rounded bg-success-bg px-1.5 py-0.5 text-[10px] font-bold uppercase text-success-text";

interface EstimateFlatTableProps {
  panels: readonly EstimatePanel[];
  drafts: Drafts;
  /** One set of column filters for every panel at once; the panel tabs keep their own. */
  filters: ColumnFilters;
  onFiltersChange: (next: ColumnFilters) => void;
}

/**
 * Every material of every panel in one table, for filtering and comparing across panels. It is
 * read only: it shows what the panel grids hold, drafts included, and edits nothing.
 */
export function EstimateFlatTable({
  panels,
  drafts,
  filters,
  onFiltersChange,
}: EstimateFlatTableProps) {
  const t = useTranslations("estimate");
  const { can } = useAuth();
  const showStock = can(StockPermission.availability);
  const canSeePrice = can(ItemPermission.referencePriceRead);
  const quantityDigits = { maximumFractionDigits: BOM_QUANTITY_DECIMALS };
  const moneyDigits = { maximumFractionDigits: MONEY_DECIMALS };

  const itemIds = useMemo(
    () => revisionItemIds(panels, drafts),
    [panels, drafts],
  );
  const stock = useStockAvailability(itemIds, showStock);
  const required = requiredByItem(panels, drafts);

  const allRows = panels.flatMap((panel) =>
    gridRows(panel, drafts).map((row) => ({ ...row, panel })),
  );
  const rows = filterRows(allRows, filters, (row: GridRow) =>
    hasUnsavedEdit(drafts, row),
  );
  const savedLines = panels.flatMap((panel) =>
    panel.bomLines.map((line) => lineWithDrafts(line, drafts)),
  );
  const columnCount = 7 + (showStock ? 3 : 0) + (canSeePrice ? 2 : 0);

  const setColumnFilter = (
    column: GridColumn,
    next: readonly string[] | undefined,
  ) => {
    const updated = { ...filters };
    if (next === undefined) delete updated[column];
    else updated[column] = next;
    onFiltersChange(updated);
  };
  const header = (column: GridColumn, label: string, extra = "") => (
    <th className={`${HEAD} ${extra}`}>
      {label}
      <EstimateColumnFilter
        label={label}
        values={distinctValues(savedLines, column)}
        selected={filters[column]}
        onChange={(next) => setColumnFilter(column, next)}
      />
    </th>
  );

  /** The color a saved line gives to a cell; a line not saved yet has none. */
  const colorOf = (row: GridRow, column: GridColumn): CellColor | undefined =>
    row.isNew
      ? undefined
      : CELL_COLOR_KEYS.find((key) => key === row.line.cellColors?.[column]);
  /** The class and color mark of a cell, the base class first. */
  const colored = (row: GridRow, column: GridColumn, base: string) => {
    const color = colorOf(row, column);
    return {
      className: color ? `${base} ${CELL_COLOR_CLASS[color]}` : base,
      "data-cell-color": color,
    };
  };

  const shortCell = (row: GridRow) => {
    const { line } = row;
    if (line.itemId === null) return t("emptyValue");
    if (stock.isLoading) return "…";
    const figures = stock.byItem.get(line.itemId);
    if (stock.isError || !figures) return t("emptyValue");
    return shortageOf(required, line.itemId, figures.available);
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-text-tertiary">{t("bom.flat.hint")}</p>
      <div className={LINE_TABLE_SCROLL_CLASS}>
        <table
          data-testid="flat-table"
          className="w-full min-w-[820px] border-separate border-spacing-0 text-sm"
        >
          <thead>
            <tr>
              <th className={HEAD}>{t("bom.flat.panel")}</th>
              {header("itemCode", t("bom.code"))}
              {header("itemName", t("bom.name"))}
              {header("itemBrand", t("bom.brand"))}
              {header("itemUnit", t("bom.unit"))}
              {header("quantity", t("bom.quantity"), "text-right")}
              {showStock ? (
                <>
                  <th className={`${HEAD} text-right`}>{t("bom.onHand")}</th>
                  <th className={`${HEAD} text-right`}>{t("bom.available")}</th>
                  <th className={`${HEAD} text-right`}>{t("bom.short")}</th>
                </>
              ) : null}
              {canSeePrice ? (
                <>
                  <th className={`${HEAD} text-right`}>{t("bom.unitCost")}</th>
                  <th className={`${HEAD} text-right`}>{t("bom.amount")}</th>
                </>
              ) : null}
              {header("note", t("bom.note"))}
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
            {rows.map((row) => {
              const { line, isNew, panel } = row;
              const kind = isNew ? "new" : "bom";
              const quantity =
                drafts[draftKey({ kind, id: line.id, field: "quantity" })] ??
                line.quantity;
              const note =
                drafts[draftKey({ kind, id: line.id, field: "note" })] ??
                line.note ??
                "";
              const unitCost =
                isNew || `bom:${line.id}:itemId` in drafts
                  ? (line.unitCost ?? 0)
                  : (drafts[
                      draftKey({ kind: "bom", id: line.id, field: "unitCost" })
                    ] ??
                    line.unitCost ??
                    0);
              const figures =
                line.itemId !== null
                  ? stock.byItem.get(line.itemId)
                  : undefined;
              const short = shortCell(row);
              return (
                <tr
                  key={`${panel.id}-${isNew ? "new-" : ""}${line.id}`}
                  className={
                    isDeletedRow(drafts, row)
                      ? "line-through opacity-60"
                      : undefined
                  }
                  data-deleted={isDeletedRow(drafts, row) ? "true" : undefined}
                >
                  <td className={CELL} data-testid={`flat-panel-${line.id}`}>
                    {panel.tag}
                  </td>
                  <td
                    {...colored(row, "itemCode", `${CELL} font-mono`)}
                    data-testid={`flat-code-${line.id}`}
                  >
                    {line.itemCode || t("emptyValue")}
                  </td>
                  <td {...colored(row, "itemName", CELL)}>
                    {line.itemName}
                    {isNew ? (
                      <span className={`${NEW_BADGE} ml-2`}>
                        {t("bom.newLine")}
                      </span>
                    ) : null}
                  </td>
                  <td {...colored(row, "itemBrand", CELL)}>
                    {line.itemBrand || t("emptyValue")}
                  </td>
                  <td {...colored(row, "itemUnit", CELL)}>{line.itemUnit}</td>
                  <td
                    {...colored(row, "quantity", NUMBER_CELL)}
                    data-testid={`flat-quantity-${line.id}`}
                  >
                    {formatNumber(Number(quantity) || 0, quantityDigits)}
                  </td>
                  {showStock ? (
                    <>
                      <td className={NUMBER_CELL}>
                        {figures
                          ? formatNumber(figures.onHand, quantityDigits)
                          : t("emptyValue")}
                      </td>
                      <td className={NUMBER_CELL}>
                        {figures
                          ? formatNumber(figures.available, quantityDigits)
                          : t("emptyValue")}
                      </td>
                      <td
                        className={NUMBER_CELL}
                        data-testid={`flat-short-${line.id}`}
                      >
                        {typeof short === "string"
                          ? short
                          : formatNumber(short.toNumber(), quantityDigits)}
                      </td>
                    </>
                  ) : null}
                  {canSeePrice ? (
                    <>
                      <td className={NUMBER_CELL}>
                        {formatNumber(Number(unitCost) || 0, moneyDigits)}
                      </td>
                      <td
                        className={`${NUMBER_CELL} font-semibold`}
                        data-testid={`flat-amount-${line.id}`}
                      >
                        {formatNumber(bomLineAmount(quantity, unitCost))}
                      </td>
                    </>
                  ) : null}
                  <td {...colored(row, "note", CELL)}>
                    {note || t("emptyValue")}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
