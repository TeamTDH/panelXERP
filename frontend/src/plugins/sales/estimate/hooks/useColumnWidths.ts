"use client";

import { useCallback, useRef, useState } from "react";

import type { GridColumn } from "@plugins/sales/estimate/utils/grid-filter";

export const MIN_WIDTH = 60;
export const MAX_WIDTH = 600;

/** Fixed starting widths (px): the table lays out from these, not from what it measures. */
export const DEFAULT_WIDTHS: Record<GridColumn, number> = {
  itemCode: 120,
  itemName: 260,
  itemBrand: 120,
  itemUnit: 80,
  quantity: 130,
  note: 220,
};

type StoredWidths = Partial<Record<GridColumn, number>>;
type UserId = number | string | null | undefined;

const storageKey = (userId: number | string) =>
  `estimate-grid-widths:${userId}`;

export const clampWidth = (width: number): number =>
  Number.isFinite(width)
    ? Math.min(Math.max(Math.round(width), MIN_WIDTH), MAX_WIDTH)
    : MIN_WIDTH;

/** What this user stored: words, unknown columns and broken JSON are dropped, numbers clamped. */
export function readStoredWidths(userId: UserId): StoredWidths {
  if (
    userId === null ||
    userId === undefined ||
    typeof window === "undefined"
  ) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(
      window.localStorage.getItem(storageKey(userId)) ?? "null",
    );
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return {};
    }
    const widths: StoredWidths = {};
    for (const column of Object.keys(DEFAULT_WIDTHS) as GridColumn[]) {
      const value = (parsed as Record<string, unknown>)[column];
      if (typeof value === "number") widths[column] = clampWidth(value);
    }
    return widths;
  } catch {
    return {};
  }
}

/**
 * Column widths of the BOM grid, kept per signed-in user in the browser. Without a user nothing is
 * read or written, so the widths of one person are never picked up by another.
 *
 * shortcut: the user id is read once, so a sign-in switch needs the page to remount (it does:
 * the estimate page sits behind the auth shell); upgrade if widths ever must follow a live switch.
 */
export function useColumnWidths(userId: UserId) {
  const [stored, setStored] = useState<StoredWidths>(() =>
    readStoredWidths(userId),
  );
  const latest = useRef(stored);

  const commit = useCallback(
    (next: StoredWidths) => {
      latest.current = next;
      setStored(next);
      if (userId === null || userId === undefined) return;
      try {
        window.localStorage.setItem(storageKey(userId), JSON.stringify(next));
      } catch {
        // A full or blocked storage only costs the memory of the widths.
      }
    },
    [userId],
  );

  const setWidth = useCallback(
    (column: GridColumn, width: number) =>
      commit({ ...latest.current, [column]: clampWidth(width) }),
    [commit],
  );
  const resetWidth = useCallback(
    (column: GridColumn) => {
      const next = { ...latest.current };
      delete next[column];
      commit(next);
    },
    [commit],
  );

  return { widths: { ...DEFAULT_WIDTHS, ...stored }, setWidth, resetWidth };
}
