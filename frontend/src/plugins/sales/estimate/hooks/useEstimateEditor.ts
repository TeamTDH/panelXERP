"use client";

import { useState } from "react";

import { useEstimateEdits } from "@plugins/sales/estimate/hooks/api/useEstimate";
import { useDraftHistory } from "@plugins/sales/estimate/hooks/useDraftHistory";
import {
  draftKey,
  parseDraft,
  type DraftField,
} from "@plugins/sales/estimate/utils/estimate-drafts";

/** A quantity must be above zero; a cost may be zero. Panels are counted in whole units. */
function parseOptionsOf(field: DraftField) {
  const isQuantity = field.field === "quantity";
  // Panels are counted in whole units and cost lines in whole VND.
  return { positive: isQuantity, integer: field.kind !== "bom" };
}

/**
 * The state of one draft revision being edited: what is typed and not saved yet, and the
 * saving of it. A cell saves when it loses focus; until then its typed value feeds the live
 * totals, and afterwards the server's answer replaces it.
 */
export function useEstimateEditor(estimateId: number, revisionKey?: number) {
  const edits = useEstimateEdits(estimateId, revisionKey);
  const history = useDraftHistory();
  const { drafts } = history;
  // Draft keys the server refused in the last Save; typing into one takes its mark away.
  const [failedKeys, setFailedKeys] = useState<ReadonlySet<string>>(new Set());

  const setDraft = (field: DraftField, value: string) => {
    const key = draftKey(field);
    history.set(key, value);
    setFailedKeys((current) => {
      if (!current.has(key)) return current;
      const next = new Set(current);
      next.delete(key);
      return next;
    });
  };

  const drop = (field: DraftField) => history.discard(draftKey(field));

  /** Saves the typed value of a cell when it differs from the saved `saved`, else reverts it. */
  const commit = (field: DraftField, saved: number) => {
    // Notes and new lines are saved together by the grid's Save, never one by one.
    if (
      field.kind === "new" ||
      (field.kind === "bom" && field.field === "note")
    ) {
      return;
    }
    const raw = drafts[draftKey(field)];
    if (raw === undefined) return;
    const value = parseDraft(raw, parseOptionsOf(field));
    if (value === null || value === saved) {
      drop(field);
      return;
    }
    // A line's quantity waits in the draft for the grid's Save; only the other fields save here.
    if (field.kind === "bom" && field.field === "quantity") return;
    const settle = { onSettled: () => drop(field) };

    if (field.kind === "panel") {
      edits.updatePanel.mutate(
        { panelId: field.id, data: { quantity: value } },
        settle,
      );
    } else if (field.kind === "bom" && field.field === "unitCost") {
      // Only the pricing route takes a unit cost; the draft BOM route refuses it.
      edits.setUnitCost.mutate(
        { lineId: field.id, data: { unitCost: value } },
        settle,
      );
    } else {
      edits.updateCostLine.mutate(
        { lineId: field.id, data: { amount: value } },
        settle,
      );
    }
  };

  const busy = Object.values(edits).some((mutation) => mutation.isPending);

  return {
    edits,
    drafts,
    setDraft,
    /** Fills several cells as one undo step. */
    setDrafts: history.setMany,
    undo: history.undo,
    redo: history.redo,
    canUndo: history.canUndo,
    canRedo: history.canRedo,
    /** Clears the `owns` drafts after a save of `sent`, unless they changed while it was in flight. */
    resetDrafts: history.reset,
    commit,
    failedKeys,
    setFailedKeys,
    dirty: history.dirty,
    /** Something typed is not saved yet, or a save is in flight. */
    unsaved: history.dirty || busy,
    busy,
  };
}

export type EstimateEditor = ReturnType<typeof useEstimateEditor>;
