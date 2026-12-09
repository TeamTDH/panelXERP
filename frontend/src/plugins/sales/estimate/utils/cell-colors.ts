import type { EstimateRevision } from "@plugins/sales/estimate/types";

/** The cells of a BOM line that can be colored; the columns the grid can select, never a price. */
export type CellColorColumn =
  "itemCode" | "itemName" | "itemBrand" | "itemUnit" | "quantity" | "note";

/** The palette the server accepts; a color is one of these names, never a free-form value. */
export const CELL_COLOR_KEYS = [
  "yellow",
  "green",
  "blue",
  "red",
  "orange",
  "gray",
] as const;
export type CellColor = (typeof CELL_COLOR_KEYS)[number];

/** The background of a colored cell. Full class names, so Tailwind finds them. */
export const CELL_COLOR_CLASS: Record<CellColor, string> = {
  yellow: "bg-yellow-200",
  green: "bg-green-200",
  blue: "bg-blue-200",
  red: "bg-red-200",
  orange: "bg-orange-200",
  gray: "bg-gray-300",
};

/** The translation key (in the `estimate` namespace) of each color's name. */
export const CELL_COLOR_LABEL: Record<CellColor, string> = {
  yellow: "bom.color.yellow",
  green: "bom.color.green",
  blue: "bom.color.blue",
  red: "bom.color.red",
  orange: "bom.color.orange",
  gray: "bom.color.gray",
};

/** One request: the cells to color, `color: null` clears a cell. */
export interface CellColorsDto {
  changes: Array<{
    lineId: number;
    column: CellColorColumn;
    color: CellColor | null;
  }>;
}

/**
 * Lays the colors of the server's answer over the revision the page holds, line by line, and
 * changes nothing else. The answer is the revision as it now stands, but the page may hold
 * unsaved edits made from the revision it loaded: a line the page does not know, or a quantity
 * that moved meanwhile, must not reach it from a color.
 */
export function patchCellColors(
  current: EstimateRevision,
  answer: EstimateRevision,
): EstimateRevision {
  const colors = new Map(
    answer.panels.flatMap((panel) =>
      panel.bomLines.map((line) => [line.id, line.cellColors] as const),
    ),
  );
  return {
    ...current,
    panels: current.panels.map((panel) => ({
      ...panel,
      bomLines: panel.bomLines.map((line) =>
        colors.has(line.id)
          ? { ...line, cellColors: colors.get(line.id) ?? {} }
          : line,
      ),
    })),
  };
}
