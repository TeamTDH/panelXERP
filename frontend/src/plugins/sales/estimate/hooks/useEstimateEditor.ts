"use client";

import { useCallback, useMemo, useRef, useState } from "react";

import { useEstimateEdits } from "@plugins/sales/estimate/hooks/api/useEstimate";
import { useDraftHistory } from "@plugins/sales/estimate/hooks/useDraftHistory";
import { useDraftPersistence } from "@plugins/sales/estimate/hooks/useDraftPersistence";
import {
  purgeExpiredDrafts,
  readStoredDraft,
} from "@plugins/sales/estimate/utils/draft-storage";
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

/** Where and for whom the draft of one revision is kept in the browser. */
export interface DraftPersistOptions {
  userId: number | null | undefined;
  /** The real revision number, so a draft of #1 never opens on #2. */
  revision: number;
  /** The `updatedAt` of the revision as loaded: a draft typed against another one is stale. */
  baseUpdatedAt: string | null;
  canSeePrices: boolean;
  /** The grid or the pricing Save can take the restored draft; otherwise it can only be discarded. */
  canEdit: boolean;
}

/** A stored draft waiting for the reader to restore or discard it. */
export interface PendingRestore {
  savedAt: number;
  /** The revision changed since the draft was typed: restoring and saving would overwrite it. */
  stale: boolean;
  canRestore: boolean;
}

/**
 * The state of one draft revision being edited: what is typed and not saved yet, and the
 * saving of it. Quantities, notes, new lines, unit costs and cost line amounts all wait for a
 * Save. Until then a typed value feeds the live totals, and afterwards the server's answer
 * replaces it.
 */
export function useEstimateEditor(
  estimateId: number,
  revisionKey?: number,
  persist?: DraftPersistOptions,
) {
  const edits = useEstimateEdits(estimateId, revisionKey);
  const history = useDraftHistory();
  const { drafts } = history;
  const userId = persist?.userId;
  const revision = persist?.revision ?? 0;
  const canSeePrices = persist?.canSeePrices ?? true;

  // The draft stored by an earlier visit, read once per user/estimate/revision. It is not applied:
  // `pending` holds it until the reader restores or discards it.
  const [chosen, setChosen] = useState(false);
  const [openedAt] = useState(() => Date.now());
  const stored = useMemo(() => {
    const parts = { userId, estimateId, revision };
    // Drafts nobody came back to for two weeks go before this one is offered.
    purgeExpiredDrafts(userId, openedAt);
    const found = readStoredDraft(parts, canSeePrices);
    return found && Object.keys(found.drafts).length > 0 ? found : null;
  }, [userId, estimateId, revision, canSeePrices, openedAt]);
  const pending = !!stored && !chosen;

  const persistence = useDraftPersistence({
    userId,
    estimateId,
    revision,
    baseUpdatedAt: persist?.baseUpdatedAt ?? null,
    canSeePrices,
    present: drafts,
    pending,
  });
  const { touch } = persistence;

  // The Save of the mounted Save bar, so that closing a tab can save and learn the outcome.
  const saveRef = useRef<(() => Promise<boolean>) | null>(null);
  const [hasSave, setHasSave] = useState(false);
  const registerSave = useCallback((save: (() => Promise<boolean>) | null) => {
    saveRef.current = save;
    setHasSave(save !== null);
  }, []);
  const saveCurrent = useCallback(
    () => (saveRef.current ? saveRef.current() : Promise.resolve(false)),
    [],
  );
  // Draft keys the server refused in the last Save; typing into one takes its mark away.
  const [failedKeys, setFailedKeys] = useState<ReadonlySet<string>>(new Set());

  const setDraft = (field: DraftField, value: string) => {
    const key = draftKey(field);
    touch();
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

  const drop = (field: DraftField) => {
    touch();
    history.discard(draftKey(field));
  };

  /** Saves the typed value of a cell when it differs from the saved `saved`, else reverts it. */
  const commit = (field: DraftField, saved: number) => {
    // Notes, new lines and panel quantities are saved together by the grid's Save, never one by
    // one. A panel quantity returns before the check below: a wrong one must stay in the draft,
    // or pressing Save (which takes the focus off the field first) would find nothing to refuse.
    if (
      field.kind === "new" ||
      field.kind === "panel" ||
      field.kind === "cost" ||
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
    // A unit cost waits for the pricing Save like a note: an invalid one must stay to block it.
    if (field.kind === "bom" && field.field === "unitCost") return;
    const value = parseDraft(raw, parseOptionsOf(field));
    if (value === null || value === saved) {
      drop(field);
    }
    // What is left (a quantity) waits in the draft for the grid's Save.
  };

  const pendingRestore: PendingRestore | null =
    pending && stored
      ? {
          savedAt: stored.savedAt,
          stale: stored.baseUpdatedAt !== (persist?.baseUpdatedAt ?? null),
          canRestore:
            stored.baseUpdatedAt === (persist?.baseUpdatedAt ?? null) &&
            !!persist?.canEdit,
        }
      : null;

  /** Puts the stored draft on the grid; what was typed meanwhile wins over the stored entry. */
  const restore = () => {
    if (!stored || !pendingRestore?.canRestore) return;
    history.hydrate({ ...stored.drafts, ...drafts });
    setChosen(true);
  };

  /** Drops the stored draft; what was typed meanwhile stays and is kept from now on. */
  const discard = () => {
    persistence.clear();
    if (Object.keys(drafts).length > 0) touch();
    setChosen(true);
  };

  /** Closing the tab: the stored draft goes, whether or not it was restored or touched. */
  const discardAll = () => {
    persistence.clear();
    setChosen(true);
  };

  const busy = Object.values(edits).some((mutation) => mutation.isPending);

  return {
    edits,
    drafts,
    setDraft,
    /** Fills several cells as one undo step. */
    setDrafts: (entries: Drafts | ((present: Drafts) => Drafts)) => {
      touch();
      history.setMany(entries);
      // A function writes keys it computes from the present (new lines), which are never marked.
      if (typeof entries !== "function") clearMarks(Object.keys(entries));
    },
    /** Removes several entries as one undo step (a line that was never saved, a panel's drafts). */
    removeDrafts: (keys: readonly string[], entries: Drafts = {}) => {
      touch();
      history.removeMany(keys, entries);
      clearMarks([...keys, ...Object.keys(entries)]);
    },
    /** Drops entries whose value was saved elsewhere: no undo step, and undo cannot bring them back. */
    discardDrafts: (keys: readonly string[]) => {
      touch();
      keys.forEach(history.discard);
      clearMarks(keys);
    },
    undo: () => {
      touch();
      history.undo();
    },
    redo: () => {
      touch();
      history.redo();
    },
    canUndo: history.canUndo,
    canRedo: history.canRedo,
    /** Clears the `owns` drafts after a save of `sent`, unless they changed while it was in flight. */
    resetDrafts: (sent: Drafts, owns?: (key: string) => boolean) => {
      // A Save settles the stored draft too, even one that was restored and not touched again;
      // what was typed while the request was in flight is kept by the touch below.
      persistence.clear();
      history.reset(sent, owns);
      touch();
      setChosen(true);
    },
    /** The Save bar registers its Save here; `saveCurrent` resolves `true` only when it saved. */
    registerSave,
    hasSave,
    saveCurrent,
    discardAll,
    /** A stored draft waits for Restore or Discard; the grid does not hold it yet. */
    pendingRestore,
    restore,
    discard,
    commit,
    failedKeys,
    setFailedKeys,
    dirty: history.dirty,
    /** Something typed is not saved yet, or a save is in flight. */
    unsaved: history.dirty || busy || pending,
    busy,
  };
}

export type EstimateEditor = ReturnType<typeof useEstimateEditor>;
