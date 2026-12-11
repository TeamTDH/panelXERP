import { parsePositiveIntId } from "@/kernel/core/lib/entity-id";

/** More open estimates than this is a list, not a row of tabs. */
export const MAX_TABS = 20;

export interface EstimateTab {
  id: number;
  code: string;
  /** The latest revision seen: the draft the tab's dot looks for is the one of this revision. */
  revision: number;
}

export interface TabsState {
  items: EstimateTab[];
  current: number | null;
}

export const EMPTY_TABS: TabsState = { items: [], current: null };

/**
 * The key of a user's open tabs. The logout wipe in the auth provider removes this exact key,
 * so the two must change together.
 */
export function tabsStorageKey(
  userId: number | null | undefined,
): string | null {
  const id = parsePositiveIntId(userId);
  return id ? `panelx.estimate-tabs.${id}` : null;
}

function parseTab(value: unknown): EstimateTab | null {
  if (typeof value !== "object" || value === null) return null;
  const { id, code, revision } = value as Record<string, unknown>;
  const parsedId = parsePositiveIntId(id);
  if (parsedId === null || typeof code !== "string" || code === "") return null;
  // Revision 0 means unknown: the draft key cannot be built, so the tab never shows a dot.
  const parsedRevision =
    typeof revision === "number" && Number.isInteger(revision) && revision > 0
      ? revision
      : 0;
  return { id: parsedId, code, revision: parsedRevision };
}

/** What storage held, or nothing: bad JSON, a wrong version, bad ids, duplicates, over 20. */
export function parseTabs(raw: string | null): TabsState {
  if (!raw) return EMPTY_TABS;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return EMPTY_TABS;
    const { v, items, current } = value as Record<string, unknown>;
    if (v !== 1 || !Array.isArray(items)) return EMPTY_TABS;
    const seen = new Set<number>();
    const kept: EstimateTab[] = [];
    for (const entry of items) {
      const tab = parseTab(entry);
      if (!tab || seen.has(tab.id)) continue;
      seen.add(tab.id);
      kept.push(tab);
      if (kept.length === MAX_TABS) break;
    }
    const currentId = parsePositiveIntId(current);
    return {
      items: kept,
      current: currentId !== null && seen.has(currentId) ? currentId : null,
    };
  } catch {
    return EMPTY_TABS;
  }
}

/** The stored text of the list: a snapshot that is equal while nothing was written. */
export function readTabsRaw(userId: number | null | undefined): string | null {
  const key = tabsStorageKey(userId);
  if (!key || typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function readTabs(userId: number | null | undefined): TabsState {
  return parseTabs(readTabsRaw(userId));
}

const listeners = new Set<() => void>();

/** Calls `onChange` after the list is written here or in another browser tab. */
export function subscribeTabs(onChange: () => void): () => void {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function writeTabs(
  userId: number | null | undefined,
  state: TabsState,
): void {
  const key = tabsStorageKey(userId);
  if (!key || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify({ v: 1, ...state }));
    listeners.forEach((notify) => notify());
  } catch {
    // Storage is full or blocked: the tabs of this visit still work, they are just not remembered.
  }
}

/** Opens or refreshes the tab of an estimate and makes it the current one; the oldest goes at 20. */
export function addTab(state: TabsState, tab: EstimateTab): TabsState {
  const exists = state.items.some((item) => item.id === tab.id);
  const items = exists
    ? state.items.map((item) => (item.id === tab.id ? tab : item))
    : [...state.items, tab].slice(-MAX_TABS);
  return { items, current: tab.id };
}

export function removeTab(state: TabsState, id: number): TabsState {
  return {
    items: state.items.filter((item) => item.id !== id),
    current: state.current === id ? null : state.current,
  };
}

/** Where to go when `id` closes: its right neighbour, else its left one, else nowhere (the list). */
export function nextAfterClose(state: TabsState, id: number): number | null {
  const index = state.items.findIndex((item) => item.id === id);
  if (index === -1) return null;
  return (state.items[index + 1] ?? state.items[index - 1])?.id ?? null;
}

/**
 * The tab a close was asked for while its page was still loading. Module state, not component
 * state, so a page that remounts on navigation still finds the question waiting.
 */
let closingRequest: number | null = null;

export function getClosingRequest(): number | null {
  return closingRequest;
}

export function setClosingRequest(id: number | null): void {
  closingRequest = id;
}
