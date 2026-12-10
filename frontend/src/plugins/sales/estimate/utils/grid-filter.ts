import type { EstimateBomLine } from "@plugins/sales/estimate/types";

/** The columns of the BOM grid, left to right; the ones the reader can select and filter. */
export const GRID_COLUMNS = [
  "itemCode",
  "itemName",
  "itemBrand",
  "itemUnit",
  "quantity",
  "note",
] as const;
export type GridColumn = (typeof GRID_COLUMNS)[number];

/** The values a column lets through; a column with no entry lets everything through. */
export type ColumnFilters = Partial<Record<GridColumn, readonly string[]>>;

interface FilterableRow {
  line: EstimateBomLine;
  isNew: boolean;
}

/** What a line holds in a column; the grid hands over saved lines with their drafted identity laid over. */
export function filterValue(line: EstimateBomLine, column: GridColumn): string {
  if (column === "quantity") return String(line.quantity);
  return String(line[column] ?? "");
}

export function hasActiveFilter(filters: ColumnFilters): boolean {
  return GRID_COLUMNS.some((column) => filters[column] !== undefined);
}

/** The distinct saved values of a column, in alphabetical (numeric for quantity) order. */
export function distinctValues(
  lines: readonly EstimateBomLine[],
  column: GridColumn,
): string[] {
  const values = [...new Set(lines.map((line) => filterValue(line, column)))];
  return column === "quantity"
    ? values.sort((a, b) => Number(a) - Number(b))
    : values.sort((a, b) => a.localeCompare(b, "vi"));
}

/**
 * The rows every active column lets through. A row typed or pasted in and not saved yet always
 * stays (it has no saved value to match), and so does a row `keep` names (one with an unsaved edit).
 */
export function filterRows<T extends FilterableRow>(
  rows: readonly T[],
  filters: ColumnFilters,
  keep?: (row: T) => boolean,
): T[] {
  if (!hasActiveFilter(filters)) return [...rows];
  return rows.filter(
    (row) =>
      row.isNew ||
      keep?.(row) === true ||
      GRID_COLUMNS.every((column) => {
        const allowed = filters[column];
        return allowed === undefined
          ? true
          : allowed.includes(filterValue(row.line, column));
      }),
  );
}
