"use client";

import { useCallback, useState } from "react";

import type { Drafts } from "@plugins/sales/estimate/utils/estimate-drafts";

/** Enough to undo a long paste session without keeping every state forever. */
const MAX_HISTORY = 100;

interface History {
  past: Drafts[];
  present: Drafts;
  future: Drafts[];
  /** The key the last `set` typed into: more typing into it is the same undo step. */
  lastKey?: string;
}

const EMPTY: History = { past: [], present: {}, future: [] };

function sameDrafts(a: Drafts, b: Drafts): boolean {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => a[key] === b[key])
  );
}

/** The next state with `next` as the present: the old present is one undo step. */
function push(history: History, next: Drafts): History {
  if (sameDrafts(history.present, next)) return history;
  return {
    past: [...history.past, history.present].slice(-MAX_HISTORY),
    present: next,
    future: [],
  };
}

/** `drafts` without the `keys`. */
function without(drafts: Drafts, keys: ReadonlySet<string>): Drafts {
  return Object.fromEntries(
    Object.entries(drafts).filter(([key]) => !keys.has(key)),
  );
}

/**
 * The states of an undo or redo chain after keys were dropped from all of them: a state that now
 * equals the one next to it would be a step that changes nothing, so it goes. `from` is the state
 * the chain starts beside (the present).
 */
function compact(
  chain: Drafts[],
  from: Drafts,
  nearestFirst: boolean,
): Drafts[] {
  const ordered = nearestFirst ? chain : [...chain].reverse();
  const kept: Drafts[] = [];
  let previous = from;
  for (const state of ordered) {
    if (sameDrafts(state, previous)) continue;
    kept.push(state);
    previous = state;
  }
  return nearestFirst ? kept : kept.reverse();
}

/**
 * The unsaved entries of the grid with an undo/redo trail. `setMany` is one step however many
 * cells it fills, so one Ctrl+Z reverts a whole paste. `discard` and `reset` are not steps:
 * they follow a save, which undo must not walk back over.
 */
export function useDraftHistory() {
  const [history, setHistory] = useState<History>(EMPTY);

  // A function receives the latest present, for entries that depend on it (temporary line ids).
  const setMany = useCallback(
    (entries: Drafts | ((present: Drafts) => Drafts)) => {
      setHistory((current) =>
        push(current, {
          ...current.present,
          ...(typeof entries === "function"
            ? entries(current.present)
            : entries),
        }),
      );
    },
    [],
  );

  // Typing into one cell is one undo step, not one per keystroke (as Excel undoes a cell edit).
  const set = useCallback((key: string, value: string) => {
    setHistory((current) => {
      const next = { ...current.present, [key]: value };
      if (current.lastKey === key && key in current.present) {
        return { ...current, present: next, future: [] };
      }
      return { ...push(current, next), lastKey: key };
    });
  }, []);

  /**
   * Removes several entries, and sets `entries`, as one undo step (the deletion of lines: new
   * ones leave the draft, saved ones are marked).
   */
  const removeMany = useCallback(
    (keys: readonly string[], entries: Drafts = {}) => {
      const gone = new Set(keys);
      setHistory((current) =>
        push(current, { ...without(current.present, gone), ...entries }),
      );
    },
    [],
  );

  /**
   * Removes an entry from the present and from every undo/redo state, without a history step:
   * its value was saved, and undo must not bring the stale typed value back.
   */
  const discard = useCallback((key: string) => {
    const without = (drafts: Drafts): Drafts => {
      const { [key]: _removed, ...rest } = drafts;
      return rest;
    };
    setHistory(({ past, present, future }) => {
      const next = without(present);
      // A state that now equals its neighbour would be an undo step that changes nothing.
      return {
        past: compact(past.map(without), next, false),
        present: next,
        future: compact(future.map(without), next, true),
      };
    });
  }, []);

  /** Starts the trail from a draft restored out of storage: not an undo step, so not undoable. */
  const hydrate = useCallback((restored: Drafts) => {
    setHistory({ past: [], present: { ...restored }, future: [] });
  }, []);

  const undo = useCallback(() => {
    setHistory(({ past, present, future }) =>
      past.length === 0
        ? { past, present, future }
        : {
            past: past.slice(0, -1),
            present: past[past.length - 1],
            future: [present, ...future],
          },
    );
  }, []);

  const redo = useCallback(() => {
    setHistory(({ past, present, future }) =>
      future.length === 0
        ? { past, present, future }
        : {
            past: [...past, present],
            present: future[0],
            future: future.slice(1),
          },
    );
  }, []);

  /**
   * Clears what a save of `sent` stored: each key of `sent` that `owns` and that still holds the
   * value it was sent with. What was typed while the request was in flight (a new key, or a sent
   * key that changed) stays, so the next save carries it; all-or-nothing would leave the sent
   * keys behind and make the next save create the same lines again. `owns` limits the clearing
   * to the keys that save carried.
   *
   * A new line that was sent now exists on the server, so all of it leaves the whole trail,
   * even when it was undone meanwhile: redo would otherwise create it a second time.
   */
  const reset = useCallback(
    (sent: Drafts, owns: (key: string) => boolean = () => true) => {
      const created = Object.keys(sent).flatMap((key) => {
        const match = /^new:(-\d+):panelId$/.exec(key);
        return match && owns(key) ? [`new:${match[1]}:`] : [];
      });
      setHistory((current) => {
        // A save that carried nothing clears nothing (a later read on the quotation screen).
        if (!Object.keys(sent).some(owns)) return current;
        const saved = new Set(
          Object.keys(sent).filter(
            (key) =>
              owns(key) &&
              key in current.present &&
              current.present[key] === sent[key],
          ),
        );
        const strip = (state: Drafts): Drafts =>
          Object.fromEntries(
            Object.entries(state).filter(
              ([key]) =>
                !saved.has(key) &&
                !created.some((prefix) => key.startsWith(prefix)),
            ),
          );
        // Always a new object, so the draft storage (cleared by the Save) is written again.
        const rest = strip(current.present);
        if (saved.size > 0 && Object.keys(rest).length === 0) return EMPTY;
        // Undo must not walk back to a state that still holds what was saved.
        return {
          past: compact(current.past.map(strip), rest, false),
          present: rest,
          future: compact(current.future.map(strip), rest, true),
        };
      });
    },
    [],
  );

  return {
    drafts: history.present,
    dirty: Object.keys(history.present).length > 0,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    set,
    setMany,
    removeMany,
    discard,
    hydrate,
    undo,
    redo,
    reset,
  };
}
