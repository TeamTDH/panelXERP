import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DRAFT_TTL_MS,
  clearStoredDraftsOf,
  disableDraftWrites,
  draftStorageKey,
  hasStoredDraft,
  purgeExpiredDrafts,
  readStoredDraft,
  removeStoredDraft,
  resetDraftWritesForTests,
  writeStoredDraft,
} from "@plugins/sales/estimate/utils/draft-storage";

const parts = { userId: 3, estimateId: 7, revision: 2 };
const key = draftStorageKey(parts) as string;

afterEach(() => {
  resetDraftWritesForTests();
  vi.restoreAllMocks();
});

describe("draft-storage", () => {
  it("builds the key from user, estimate and the real revision number", () => {
    expect(key).toBe("panelx.estimate-draft.3.7.2");
    expect(draftStorageKey({ ...parts, userId: null })).toBeNull();
    expect(draftStorageKey({ ...parts, userId: 0 })).toBeNull();
    expect(draftStorageKey({ ...parts, estimateId: 1.5 })).toBeNull();
  });

  it("returns nothing for an invalid key and does not write", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const invalid = { ...parts, userId: undefined };

    expect(
      writeStoredDraft(invalid, { baseUpdatedAt: null, drafts: { a: "1" } }),
    ).toBe(false);
    expect(readStoredDraft(invalid, true)).toBeNull();
    expect(hasStoredDraft(invalid, true)).toBe(false);
    expect(setItem).not.toHaveBeenCalled();
  });

  it("writes and reads a draft with its base timestamp", () => {
    writeStoredDraft(parts, {
      baseUpdatedAt: "2026-12-01T00:00:00.000Z",
      drafts: { "bom:1:quantity": "5" },
      now: 1000,
    });

    expect(readStoredDraft(parts, true)).toEqual({
      v: 1,
      savedAt: 1000,
      baseUpdatedAt: "2026-12-01T00:00:00.000Z",
      drafts: { "bom:1:quantity": "5" },
    });
    expect(hasStoredDraft(parts, true)).toBe(true);
  });

  it("skips lookup keys", () => {
    writeStoredDraft(parts, {
      baseUpdatedAt: null,
      drafts: { "bom:1:quantity": "5", "bom:1:lookup": "1" },
    });

    expect(readStoredDraft(parts, true)?.drafts).toEqual({
      "bom:1:quantity": "5",
    });
  });

  it("drops price keys without permission", () => {
    const drafts = {
      "bom:1:quantity": "5",
      "bom:1:unitCost": "100",
      "bom:1:itemCost": "100",
      "new:-1:unitCost": "100",
      "cost:4:amount": "9",
      "new:-1:quantity": "2",
    };
    writeStoredDraft(parts, { baseUpdatedAt: null, drafts });

    // A later reader without the permission never gets the prices back.
    expect(readStoredDraft(parts, false)?.drafts).toEqual({
      "bom:1:quantity": "5",
      "new:-1:quantity": "2",
    });
    expect(readStoredDraft(parts, true)?.drafts).toEqual(drafts);

    // And a writer without the permission never stores them.
    writeStoredDraft(parts, {
      baseUpdatedAt: null,
      drafts,
      canSeePrices: false,
    });
    expect(readStoredDraft(parts, true)?.drafts).toEqual({
      "bom:1:quantity": "5",
      "new:-1:quantity": "2",
    });
  });

  it("removes the key when the draft to write is empty", () => {
    writeStoredDraft(parts, { baseUpdatedAt: null, drafts: { a: "1" } });
    writeStoredDraft(parts, { baseUpdatedAt: null, drafts: {} });

    expect(window.localStorage.getItem(key)).toBeNull();
  });

  it("reads corrupt JSON as null", () => {
    for (const raw of [
      "{not json",
      "null",
      '{"v":2,"savedAt":1,"baseUpdatedAt":null,"drafts":{}}',
      '{"v":1,"savedAt":"x","baseUpdatedAt":null,"drafts":{}}',
      '{"v":1,"savedAt":1,"baseUpdatedAt":null,"drafts":{"a":5}}',
    ]) {
      window.localStorage.setItem(key, raw);
      expect(readStoredDraft(parts, true)).toBeNull();
    }
  });

  it("survives a full storage", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });

    expect(
      writeStoredDraft(parts, { baseUpdatedAt: null, drafts: { a: "1" } }),
    ).toBe(false);
  });

  it("removeStoredDraft removes only that key", () => {
    writeStoredDraft(parts, { baseUpdatedAt: null, drafts: { a: "1" } });
    const other = { ...parts, revision: 3 };
    writeStoredDraft(other, { baseUpdatedAt: null, drafts: { a: "1" } });

    removeStoredDraft(parts);

    expect(readStoredDraft(parts, true)).toBeNull();
    expect(readStoredDraft(other, true)).not.toBeNull();
  });

  it("purges drafts older than 14 days and corrupt ones, only of that user", () => {
    const now = 100 * DRAFT_TTL_MS;
    const fresh = { ...parts, estimateId: 1 };
    const old = { ...parts, estimateId: 2 };
    const corrupt = { ...parts, estimateId: 3 };
    const otherUser = { ...parts, userId: 30, estimateId: 2 };
    writeStoredDraft(fresh, {
      baseUpdatedAt: null,
      drafts: { a: "1" },
      now: now - 1000,
    });
    writeStoredDraft(old, {
      baseUpdatedAt: null,
      drafts: { a: "1" },
      now: now - DRAFT_TTL_MS - 1,
    });
    writeStoredDraft(otherUser, {
      baseUpdatedAt: null,
      drafts: { a: "1" },
      now: now - DRAFT_TTL_MS - 1,
    });
    window.localStorage.setItem(draftStorageKey(corrupt) as string, "{bad");

    purgeExpiredDrafts(3, now);

    expect(readStoredDraft(fresh, true)).not.toBeNull();
    expect(readStoredDraft(old, true)).toBeNull();
    expect(
      window.localStorage.getItem(draftStorageKey(corrupt) as string),
    ).toBeNull();
    // Another user's draft is none of this reader's business, however old.
    expect(readStoredDraft(otherUser, true)).not.toBeNull();
  });

  it("clearing user 3 keeps user 30", () => {
    writeStoredDraft(parts, { baseUpdatedAt: null, drafts: { a: "1" } });
    const user30 = { ...parts, userId: 30 };
    writeStoredDraft(user30, { baseUpdatedAt: null, drafts: { a: "1" } });
    window.localStorage.setItem("unrelated", "x");

    clearStoredDraftsOf(3);

    expect(readStoredDraft(parts, true)).toBeNull();
    expect(readStoredDraft(user30, true)).not.toBeNull();
    expect(window.localStorage.getItem("unrelated")).toBe("x");
  });

  it("writes nothing after writes are disabled, but still clears", () => {
    writeStoredDraft(parts, { baseUpdatedAt: null, drafts: { a: "1" } });
    disableDraftWrites();

    expect(
      writeStoredDraft(
        { ...parts, revision: 9 },
        { baseUpdatedAt: null, drafts: { a: "1" } },
      ),
    ).toBe(false);
    expect(readStoredDraft({ ...parts, revision: 9 }, true)).toBeNull();

    clearStoredDraftsOf(3);
    expect(readStoredDraft(parts, true)).toBeNull();
  });
});
