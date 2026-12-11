import type { Drafts } from "@plugins/sales/estimate/utils/estimate-drafts";

/** A draft older than this was abandoned: it is dropped when its owner opens an estimate. */
export const DRAFT_TTL_MS = 14 * 24 * 60 * 60 * 1000;

const PREFIX = "panelx.estimate-draft.";

export interface DraftKeyParts {
  userId: number | null | undefined;
  estimateId: number;
  /** The real revision number (`revision.revision`), never "latest". */
  revision: number;
}

export interface StoredDraft {
  v: 1;
  savedAt: number;
  /** The `updatedAt` of the revision the draft was typed against. */
  baseUpdatedAt: string | null;
  drafts: Record<string, string>;
}

/** Set on logout: the page is about to reload, and a late timer must not write the draft back. */
let writesDisabled = false;

export function disableDraftWrites(): void {
  writesDisabled = true;
}

/** Test only: the flag otherwise lives until the page reloads. */
export function resetDraftWritesForTests(): void {
  writesDisabled = false;
}

function positiveInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

/** `null` until the user id (which arrives after the first render) is a positive integer. */
export function draftStorageKey(parts: DraftKeyParts): string | null {
  const { userId, estimateId, revision } = parts;
  if (
    !positiveInt(userId) ||
    !positiveInt(estimateId) ||
    !positiveInt(revision)
  ) {
    return null;
  }
  return `${PREFIX}${userId}.${estimateId}.${revision}`;
}

/** Prices are stored as typed, so they follow the permission of whoever reads them. */
const PRICE_KEY =
  /^(bom:\d+:(unitCost|itemCost)|new:-\d+:unitCost|cost:\d+:amount)$/;

/** `lookup` only says a typed code is being resolved; it means nothing after a reload. */
function keepKey(key: string, canSeePrices: boolean): boolean {
  if (key.endsWith(":lookup")) return false;
  return canSeePrices || !PRICE_KEY.test(key);
}

function filterKeys(
  drafts: Drafts,
  canSeePrices: boolean,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(drafts).filter(([key]) => keepKey(key, canSeePrices)),
  );
}

/** The browser's storage, or `null` where it is blocked (private mode, disabled cookies). */
function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function parseStored(raw: string | null): StoredDraft | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return null;
    const { v, savedAt, baseUpdatedAt, drafts } = value as Record<
      string,
      unknown
    >;
    if (v !== 1 || typeof savedAt !== "number") return null;
    if (baseUpdatedAt !== null && typeof baseUpdatedAt !== "string") {
      return null;
    }
    if (typeof drafts !== "object" || drafts === null) return null;
    const entries = Object.entries(drafts);
    if (!entries.every(([, entry]) => typeof entry === "string")) return null;
    return {
      v: 1,
      savedAt,
      baseUpdatedAt,
      drafts: Object.fromEntries(entries) as Record<string, string>,
    };
  } catch {
    return null;
  }
}

/** The stored draft, without the price keys when the reader may not see prices. */
export function readStoredDraft(
  parts: DraftKeyParts,
  canSeePrices: boolean,
): StoredDraft | null {
  const key = draftStorageKey(parts);
  const store = storage();
  if (!key || !store) return null;
  try {
    const stored = parseStored(store.getItem(key));
    return (
      stored && { ...stored, drafts: filterKeys(stored.drafts, canSeePrices) }
    );
  } catch {
    return null;
  }
}

/** Whether there is something to restore (a draft of only prices is nothing to this reader). */
export function hasStoredDraft(
  parts: DraftKeyParts,
  canSeePrices: boolean,
): boolean {
  const stored = readStoredDraft(parts, canSeePrices);
  return !!stored && Object.keys(stored.drafts).length > 0;
}

/** Writes `drafts` (filtered); an empty result removes the key. Never throws; `false` if not written. */
export function writeStoredDraft(
  parts: DraftKeyParts,
  options: {
    baseUpdatedAt: string | null;
    drafts: Drafts;
    canSeePrices?: boolean;
    now?: number;
  },
): boolean {
  const key = draftStorageKey(parts);
  const store = storage();
  if (writesDisabled || !key || !store) return false;
  const drafts = filterKeys(options.drafts, options.canSeePrices ?? true);
  try {
    if (Object.keys(drafts).length === 0) {
      store.removeItem(key);
      return true;
    }
    const stored: StoredDraft = {
      v: 1,
      savedAt: options.now ?? Date.now(),
      baseUpdatedAt: options.baseUpdatedAt,
      drafts,
    };
    store.setItem(key, JSON.stringify(stored));
    return true;
  } catch {
    // Storage full or blocked: losing the autosave must not break typing.
    return false;
  }
}

export function removeStoredDraft(parts: DraftKeyParts): void {
  const key = draftStorageKey(parts);
  const store = storage();
  if (writesDisabled || !key || !store) return;
  try {
    store.removeItem(key);
  } catch {
    // Nothing to do: the key stays and expires after 14 days.
  }
}

function keysWithPrefix(store: Storage, prefix: string): string[] {
  const keys: string[] = [];
  for (let index = 0; index < store.length; index += 1) {
    const key = store.key(index);
    if (key?.startsWith(prefix)) keys.push(key);
  }
  return keys;
}

/** Removes this user's drafts that are corrupt or older than 14 days. */
export function purgeExpiredDrafts(
  userId: number | null | undefined,
  now: number,
): void {
  const store = storage();
  if (!positiveInt(userId) || !store) return;
  try {
    // The dot after the id keeps user 3 from reaching the keys of user 30.
    for (const key of keysWithPrefix(store, `${PREFIX}${userId}.`)) {
      const stored = parseStored(store.getItem(key));
      if (!stored || now - stored.savedAt > DRAFT_TTL_MS) store.removeItem(key);
    }
  } catch {
    // Same as above: a draft that cannot be purged now is purged on a later open.
  }
}

/** Logout: removes every draft of this user, and only theirs. Works even after writes are disabled. */
export function clearStoredDraftsOf(userId: number | null | undefined): void {
  const store = storage();
  if (!positiveInt(userId) || !store) return;
  try {
    for (const key of keysWithPrefix(store, `${PREFIX}${userId}.`)) {
      store.removeItem(key);
    }
  } catch {
    // Storage is blocked: there is nothing stored to leak either.
  }
}
