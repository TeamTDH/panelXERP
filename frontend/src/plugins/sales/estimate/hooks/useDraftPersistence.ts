"use client";

import { useCallback, useEffect, useRef } from "react";

import {
  draftStorageKey,
  removeStoredDraft,
  writeStoredDraft,
} from "@plugins/sales/estimate/utils/draft-storage";

import type { Drafts } from "@plugins/sales/estimate/utils/estimate-drafts";

/** Typing is saved once the reader pauses this long. */
const DEBOUNCE_MS = 500;

interface Options {
  userId: number | null | undefined;
  estimateId: number;
  revision: number;
  baseUpdatedAt: string | null;
  canSeePrices: boolean;
  present: Drafts;
  /** A stored draft waits for Restore or Discard: nothing may be written or removed meanwhile. */
  pending: boolean;
}

interface Target {
  parts: {
    userId: number | null | undefined;
    estimateId: number;
    revision: number;
  };
  baseUpdatedAt: string | null;
  canSeePrices: boolean;
}

/**
 * Keeps the grid's unsaved entries in `localStorage`. It writes only after `touch()` (the reader
 * changed something in this visit), so opening an estimate with an empty grid never erases the
 * draft that is waiting to be restored. `clear()` is for a Save, a reset or a Discard.
 */
export function useDraftPersistence(options: Options) {
  const {
    userId,
    estimateId,
    revision,
    baseUpdatedAt,
    canSeePrices,
    present,
    pending,
  } = options;
  const storageKey = draftStorageKey({ userId, estimateId, revision });

  const presentRef = useRef(present);
  const pendingRef = useRef(pending);
  const touchedRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Where the waiting write goes, captured when the timer was set: a key change must not
  // redirect it to the next estimate.
  const targetRef = useRef<Target | null>(null);
  const currentRef = useRef<Target>({
    parts: { userId, estimateId, revision },
    baseUpdatedAt,
    canSeePrices,
  });

  // Declared first, so the refs are current when the effects below run.
  useEffect(() => {
    presentRef.current = present;
    pendingRef.current = pending;
    currentRef.current = {
      parts: { userId, estimateId, revision },
      baseUpdatedAt,
      canSeePrices,
    };
  });

  const cancel = useCallback(() => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
    targetRef.current = null;
  }, []);

  /** Writes the waiting draft now (the page or the key is going away). */
  const flush = useCallback(() => {
    const target = targetRef.current;
    const waiting = timerRef.current !== null;
    cancel();
    if (!waiting || !target || !touchedRef.current || pendingRef.current) {
      return;
    }
    writeStoredDraft(target.parts, {
      baseUpdatedAt: target.baseUpdatedAt,
      drafts: presentRef.current,
      canSeePrices: target.canSeePrices,
    });
  }, [cancel]);

  useEffect(() => {
    if (!storageKey || !touchedRef.current || pending) return;
    cancel();
    targetRef.current = currentRef.current;
    timerRef.current = setTimeout(flush, DEBOUNCE_MS);
  }, [present, pending, storageKey, cancel, flush]);

  // Unmount or another estimate/revision: what was typed in the last 500 ms is not lost.
  useEffect(() => flush, [storageKey, flush]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [flush]);

  const touch = useCallback(() => {
    touchedRef.current = true;
  }, []);

  const clear = useCallback(() => {
    cancel();
    touchedRef.current = false;
    removeStoredDraft(currentRef.current.parts);
  }, [cancel]);

  return { touch, clear };
}
