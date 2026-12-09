import type { EstimatePanel } from "@plugins/sales/estimate/types";
import type { PanelFigures } from "@plugins/sales/estimate/utils/estimate-totals";

/**
 * What the reader has typed into a field and not saved yet, keyed by `draftKey`. The server
 * keeps the saved figures; these exist so the totals on screen move while a cell is typed.
 */
export type Drafts = Readonly<Record<string, string>>;

export type DraftField =
  | { kind: "panel"; id: number; field: "quantity" }
  | { kind: "bom"; id: number; field: "quantity" | "unitCost" | "note" }
  | { kind: "cost"; id: number; field: "amount" }
  // A line typed or pasted in but not saved yet; `id` is a temporary negative number that no
  // saved line can have, and `panelId` says which panel it will be added to.
  | { kind: "new"; id: number; field: NewLineField };

export type NewLineField =
  | "panelId"
  | "itemId"
  | "itemCode"
  | "itemName"
  | "itemBrand"
  | "itemUnit"
  | "quantity"
  | "unitCost"
  | "note";

export function draftKey(field: DraftField): string {
  return `${field.kind}:${field.id}:${field.field}`;
}

/** The draft key that marks a saved line for deletion: the line goes when the grid saves. */
export function deleteKey(lineId: number): string {
  return `del:${lineId}`;
}

/** The ids of the saved lines marked for deletion. */
export function deletedLineIds(drafts: Drafts): number[] {
  return Object.keys(drafts)
    .map((key) => /^del:(\d+)$/.exec(key))
    .filter(
      (match): match is RegExpExecArray =>
        match !== null && drafts[match[0]] === "1",
    )
    .map((match) => Number(match[1]));
}

/** The temporary ids of the unsaved new lines of `panelId`, in the order they were created. */
export function newLineIds(drafts: Drafts, panelId: number): number[] {
  return Object.keys(drafts)
    .map((key) => /^new:(-\d+):panelId$/.exec(key))
    .filter(
      (match): match is RegExpExecArray =>
        match !== null && drafts[match[0]] === String(panelId),
    )
    .map((match) => Number(match[1]))
    .sort((a, b) => b - a);
}

/** The figures of a panel with the unsaved entries laid over the stored ones. */
export function panelFigures(
  panel: EstimatePanel,
  drafts: Drafts,
): PanelFigures {
  return {
    quantity: drafts[`panel:${panel.id}:quantity`] ?? panel.quantity,
    bomLines: [
      // A line marked for deletion is about to go, so it no longer counts.
      ...panel.bomLines
        .filter((line) => drafts[deleteKey(line.id)] !== "1")
        .map((line) => ({
          quantity: drafts[`bom:${line.id}:quantity`] ?? line.quantity,
          unitCost: drafts[`bom:${line.id}:unitCost`] ?? line.unitCost ?? 0,
        })),
      // New lines count towards the totals before they are saved.
      ...newLineIds(drafts, panel.id).map((id) => ({
        quantity: drafts[`new:${id}:quantity`] ?? 0,
        unitCost: drafts[`new:${id}:unitCost`] ?? 0,
      })),
    ],
    costLines: (panel.costLines ?? []).map((line) => ({
      amount: drafts[`cost:${line.id}:amount`] ?? line.amount,
    })),
  };
}

/**
 * The number a draft would save, or `null` when it is not one the server accepts: blank,
 * not a number, negative, or zero where a quantity must be positive.
 */
export function parseDraft(
  raw: string,
  options: { positive: boolean; integer?: boolean },
): number | null {
  if (raw.trim() === "") return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return null;
  if (options.positive && value <= 0) return null;
  if (options.integer && !Number.isInteger(value)) return null;
  return value;
}
