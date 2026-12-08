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
   * Removes an entry from the present and from every undo/redo state, without a history step:
   * its value was saved, and undo must not bring the stale typed value back.
   */
  const discard = useCallback((key: string) => {
    const without = (drafts: Drafts): Drafts => {
      const { [key]: _removed, ...rest } = drafts;
      return rest;
    };
    setHistory(({ past, present, future }) => ({
      past: past.map(without),
      present: without(present),
      future: future.map(without),
    }));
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
   * Clears the drafts after a save of `sent`, but only when nothing changed since it was sent:
   * entries typed while the request was in flight must survive. `owns` limits the check and the
   * clearing to the keys that save carried; other entries (a panel quantity with its own
   * request in flight) neither block the reset nor get wiped by it.
   */
  const reset = useCallback(
    (sent: Drafts, owns: (key: string) => boolean = () => true) => {
      setHistory((current) => {
        const mine = Object.fromEntries(
          Object.entries(current.present).filter(([key]) => owns(key)),
        );
        if (!sameDrafts(mine, sent)) return current;
        const rest = Object.fromEntries(
          Object.entries(current.present).filter(([key]) => !owns(key)),
        );
        return { past: [], present: rest, future: [] };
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
    discard,
    undo,
    redo,
    reset,
  };
}
