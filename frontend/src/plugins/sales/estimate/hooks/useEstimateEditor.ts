"use client";

import { useState } from "react";

import { useEstimateEdits } from "@plugins/sales/estimate/hooks/api/useEstimate";
import { useDraftHistory } from "@plugins/sales/estimate/hooks/useDraftHistory";
import {
  draftKey,
  parseDraft,
  type DraftField,
  type Drafts,
} from "@plugins/sales/estimate/utils/estimate-drafts";

/** A quantity must be above zero; a cost may be zero. Panels are counted in whole units. */
function parseOptionsOf(field: DraftField) {
  const isQuantity = field.field === "quantity";
  // Panels are counted in whole units and cost lines in whole VND.
  return { positive: isQuantity, integer: field.kind !== "bom" };
}

/**
 * The state of one draft revision being edited: what is typed and not saved yet, and the
 * saving of it. A pricing cell saves when it loses focus (the rest wait for the grid's Save); until then its typed value feeds the live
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

  const clearMarks = (keys: readonly string[]) =>
    setFailedKeys((current) => {
      const next = new Set([...current].filter((key) => !keys.includes(key)));
      return next.size === current.size ? current : next;
    });

  const drop = (field: DraftField) => history.discard(draftKey(field));

  /** Saves the typed value of a cell when it differs from the saved `saved`, else reverts it. */
  const commit = (field: DraftField, saved: number) => {
    // Notes, new lines and panel quantities are saved together by the grid's Save, never one by
    // one. A panel quantity returns before the check below: a wrong one must stay in the draft,
    // or pressing Save (which takes the focus off the field first) would find nothing to refuse.
    if (
      field.kind === "new" ||
      field.kind === "panel" ||
      (field.kind === "bom" && field.field === "note")
    ) {
      return;
    }
    const raw = drafts[draftKey(field)];
    if (raw === undefined) return;
    // A line being relinked takes its price from the new item on Save: a typed price would be
    // overwritten there, so it is not saved on its own.
    if (
      field.kind === "bom" &&
      field.field === "unitCost" &&
      drafts[`bom:${field.id}:itemId`] !== undefined
    ) {
      drop(field);
      return;
    }
    const value = parseDraft(raw, parseOptionsOf(field));
    if (value === null || value === saved) {
      drop(field);
      return;
    }
    // A line's quantity waits in the draft for the grid's Save; only the other fields save here.
    if (field.kind === "bom" && field.field === "quantity") return;
    const settle = { onSettled: () => drop(field) };

    if (field.kind === "bom" && field.field === "unitCost") {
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
    setDrafts: (entries: Drafts | ((present: Drafts) => Drafts)) => {
      history.setMany(entries);
      // A function writes keys it computes from the present (new lines), which are never marked.
      if (typeof entries !== "function") clearMarks(Object.keys(entries));
    },
    /** Removes several entries as one undo step (a line that was never saved, a panel's drafts). */
    removeDrafts: (keys: readonly string[], entries: Drafts = {}) => {
      history.removeMany(keys, entries);
      clearMarks([...keys, ...Object.keys(entries)]);
    },
    /** Drops entries whose value was saved elsewhere: no undo step, and undo cannot bring them back. */
    discardDrafts: (keys: readonly string[]) => {
      keys.forEach(history.discard);
      clearMarks(keys);
    },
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
