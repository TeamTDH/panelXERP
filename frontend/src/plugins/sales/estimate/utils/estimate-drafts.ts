import type {
  EstimateBomLine,
  EstimatePanel,
} from "@plugins/sales/estimate/types";
import type { PanelFigures } from "@plugins/sales/estimate/utils/estimate-totals";

/**
 * What the reader has typed into a field and not saved yet, keyed by `draftKey`. The server
 * keeps the saved figures; these exist so the totals on screen move while a cell is typed.
 */
export type Drafts = Readonly<Record<string, string>>;

export type DraftField =
  | { kind: "panel"; id: number; field: "quantity" }
  | { kind: "bom"; id: number; field: BomField }
  | { kind: "cost"; id: number; field: "amount" }
  // A line typed or pasted in but not saved yet; `id` is a temporary negative number that no
  // saved line can have, and `panelId` says which panel it will be added to.
  | { kind: "new"; id: number; field: NewLineField };

/**
 * The identity of a saved line while it is being changed: the typed code, the chosen item, the
 * copy of its name, brand and unit, and the price the new item brings (`itemCost`, apart from
 * `unitCost` so that a Save can clear it). `lookup` is set while a typed code is being resolved.
 */
export type BomIdentityField =
  | "itemCode"
  | "itemId"
  | "itemName"
  | "itemBrand"
  | "itemUnit"
  | "itemCost"
  | "lookup";

export type BomField = "quantity" | "unitCost" | "note" | BomIdentityField;

export const BOM_IDENTITY_FIELDS: readonly BomIdentityField[] = [
  "itemCode",
  "itemId",
  "itemName",
  "itemBrand",
  "itemUnit",
  "itemCost",
  "lookup",
];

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

/**
 * A saved line as the reader sees it: the drafted code, item, name, brand, unit and cost laid
 * over the stored ones. Every surface that shows or counts the identity of a line reads it here.
 */
export function lineWithDrafts<L extends EstimateBomLine>(
  line: L,
  drafts: Drafts,
): L {
  const at = (field: BomIdentityField) => drafts[`bom:${line.id}:${field}`];
  const itemId = at("itemId");
  const brand = at("itemBrand");
  const cost = at("itemCost");
  return {
    ...line,
    ...(itemId !== undefined && { itemId: Number(itemId) }),
    ...(at("itemCode") !== undefined && { itemCode: at("itemCode") }),
    ...(at("itemName") !== undefined && { itemName: at("itemName") }),
    ...(brand !== undefined && { itemBrand: brand || null }),
    ...(at("itemUnit") !== undefined && { itemUnit: at("itemUnit") }),
    ...(cost !== undefined && { unitCost: Number(cost) }),
  };
}

/** The item a reader picked for a line, with its reference price when the reader may see it. */
export interface PickedItem {
  id: number;
  code: string;
  name: string;
  brand?: string | null;
  unit: string;
  /** `undefined`: no permission to see prices; `null`: the item has none. */
  referencePrice?: number | null;
}

/** The draft entries of choosing `item` for a saved line; one undo step when set together. */
export function identityDrafts(
  lineId: number,
  item: PickedItem,
): Record<string, string> {
  const key = (field: BomIdentityField) => `bom:${lineId}:${field}`;
  return {
    [key("itemId")]: String(item.id),
    [key("itemCode")]: item.code,
    [key("itemName")]: item.name,
    [key("itemBrand")]: item.brand ?? "",
    [key("itemUnit")]: item.unit,
    // Without the right to see prices the cost is left to the server, which reprices on Save.
    ...(item.referencePrice !== undefined && {
      [key("itemCost")]: String(item.referencePrice ?? 0),
    }),
  };
}

/** Every identity draft key of a saved line. */
export function identityKeys(lineId: number): string[] {
  return BOM_IDENTITY_FIELDS.map((field) => `bom:${lineId}:${field}`);
}

/**
 * The draft keys that belong to a panel: its quantity, and with `withLines` those of its lines,
 * cost lines and new lines too (a panel that is gone takes them along).
 */
export function panelDraftKeys(
  panel: EstimatePanel,
  drafts: Drafts,
  withLines: boolean,
): string[] {
  const own = [`panel:${panel.id}:quantity`];
  if (!withLines) return own;
  for (const line of panel.bomLines) {
    own.push(
      deleteKey(line.id),
      `bom:${line.id}:quantity`,
      `bom:${line.id}:note`,
      `bom:${line.id}:unitCost`,
      ...identityKeys(line.id),
    );
  }
  for (const cost of panel.costLines ?? []) {
    own.push(`cost:${cost.id}:amount`);
  }
  for (const id of newLineIds(drafts, panel.id)) {
    own.push(
      ...Object.keys(drafts).filter((key) => key.startsWith(`new:${id}:`)),
    );
  }
  return own;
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
          unitCost:
            drafts[`bom:${line.id}:itemCost`] ??
            drafts[`bom:${line.id}:unitCost`] ??
            line.unitCost ??
            0,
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
