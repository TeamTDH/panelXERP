import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NotificationProvider } from "@/kernel/core/contexts/NotificationContext";
import viCommon from "@/kernel/langs/vi/common.json";
import viEstimate from "@/kernel/langs/vi/estimate.json";
import viModal from "@/kernel/langs/vi/modal.json";
import viStatus from "@/kernel/langs/vi/status.json";

import { useDraftPersistence } from "@plugins/sales/estimate/hooks/useDraftPersistence";
import { useEstimateEditor } from "@plugins/sales/estimate/hooks/useEstimateEditor";
import {
  disableDraftWrites,
  draftStorageKey,
  readStoredDraft,
  resetDraftWritesForTests,
  writeStoredDraft,
} from "@plugins/sales/estimate/utils/draft-storage";

import type { Drafts } from "@plugins/sales/estimate/utils/estimate-drafts";

const base = {
  userId: 3 as number | null,
  estimateId: 7,
  revision: 2,
  baseUpdatedAt: "2026-12-01T00:00:00.000Z",
  canSeePrices: true,
  present: {} as Drafts,
  pending: false,
};
const parts = { userId: 3, estimateId: 7, revision: 2 };
const stored = () => readStoredDraft(parts, true);

function mount(initial: Partial<typeof base> = {}) {
  return renderHook((props: typeof base) => useDraftPersistence(props), {
    initialProps: { ...base, ...initial },
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  resetDraftWritesForTests();
  vi.restoreAllMocks();
});

describe("useDraftPersistence", () => {
  it("writes after the debounce", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const { result, rerender } = mount();

    act(() => result.current.touch());
    rerender({ ...base, present: { "bom:1:quantity": "5" } });
    act(() => void vi.advanceTimersByTime(499));
    expect(setItem).not.toHaveBeenCalled();

    // Typing again restarts the wait: one write for the whole burst.
    rerender({ ...base, present: { "bom:1:quantity": "55" } });
    act(() => void vi.advanceTimersByTime(499));
    expect(setItem).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(1));

    expect(setItem).toHaveBeenCalledTimes(1);
    expect(stored()?.drafts).toEqual({ "bom:1:quantity": "55" });
    expect(stored()?.baseUpdatedAt).toBe(base.baseUpdatedAt);
  });

  it("flushes on unmount", () => {
    const { result, rerender, unmount } = mount();
    act(() => result.current.touch());
    rerender({ ...base, present: { "bom:1:quantity": "5" } });
    expect(stored()).toBeNull();

    unmount();

    expect(stored()?.drafts).toEqual({ "bom:1:quantity": "5" });
  });

  it("flushes into the old key when the key changes", () => {
    const { result, rerender } = mount();
    act(() => result.current.touch());
    rerender({ ...base, present: { "bom:1:quantity": "5" } });

    // A tab switch inside 500 ms: the draft belongs to estimate 7, not to 8.
    rerender({ ...base, estimateId: 8, present: { "bom:1:quantity": "5" } });

    expect(stored()?.drafts).toEqual({ "bom:1:quantity": "5" });
    expect(readStoredDraft({ ...parts, estimateId: 8 }, true)).toBeNull();
  });

  it("flushes on pagehide", () => {
    const { result, rerender } = mount();
    act(() => result.current.touch());
    rerender({ ...base, present: { "bom:1:quantity": "5" } });

    act(() => void window.dispatchEvent(new Event("pagehide")));

    expect(stored()?.drafts).toEqual({ "bom:1:quantity": "5" });
  });

  it("flushes when the tab is hidden", () => {
    const { result, rerender } = mount();
    act(() => result.current.touch());
    rerender({ ...base, present: { "bom:1:quantity": "5" } });
    const hidden = vi
      .spyOn(document, "visibilityState", "get")
      .mockReturnValue("hidden");

    act(() => void document.dispatchEvent(new Event("visibilitychange")));

    hidden.mockRestore();
    expect(stored()?.drafts).toEqual({ "bom:1:quantity": "5" });
  });

  it("does not delete the stored draft before a change", () => {
    writeStoredDraft(parts, {
      baseUpdatedAt: null,
      drafts: { "bom:1:quantity": "5" },
    });
    const { unmount } = mount({ present: {} });

    // Mounting with an empty grid (a reload) and leaving again must not touch the draft.
    act(() => void vi.advanceTimersByTime(2000));
    unmount();

    expect(stored()?.drafts).toEqual({ "bom:1:quantity": "5" });
  });

  it("holds writes while restore is pending", () => {
    writeStoredDraft(parts, {
      baseUpdatedAt: null,
      drafts: { "bom:1:quantity": "5" },
    });
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const removeItem = vi.spyOn(Storage.prototype, "removeItem");
    const { result, rerender, unmount } = mount({ pending: true });

    act(() => result.current.touch());
    rerender({ ...base, pending: true, present: { "bom:1:quantity": "9" } });
    act(() => void vi.advanceTimersByTime(2000));
    unmount();

    expect(setItem).not.toHaveBeenCalled();
    expect(removeItem).not.toHaveBeenCalled();
  });

  it("typing while pending writes nothing and a later choice then writes it", () => {
    writeStoredDraft(parts, {
      baseUpdatedAt: null,
      drafts: { "bom:1:quantity": "5" },
    });
    const { result, rerender } = mount({ pending: true });
    act(() => result.current.touch());
    rerender({ ...base, pending: true, present: { "bom:2:note": "x" } });
    act(() => void vi.advanceTimersByTime(2000));
    expect(stored()?.drafts).toEqual({ "bom:1:quantity": "5" });

    // The reader chose: what is on the grid (restored or typed) is now the draft.
    rerender({
      ...base,
      pending: false,
      present: { "bom:1:quantity": "5", "bom:2:note": "x" },
    });
    act(() => void vi.advanceTimersByTime(500));

    expect(stored()?.drafts).toEqual({
      "bom:1:quantity": "5",
      "bom:2:note": "x",
    });
  });

  it("clear removes the key even when untouched", () => {
    writeStoredDraft(parts, {
      baseUpdatedAt: null,
      drafts: { "bom:1:quantity": "5" },
    });
    // Restored (hydrated, so not touched), then saved: the key must go.
    const { result } = mount({ present: { "bom:1:quantity": "5" } });

    act(() => result.current.clear());

    expect(stored()).toBeNull();
  });

  it("no write after Save cleared", () => {
    const { result, rerender } = mount();
    act(() => result.current.touch());
    rerender({ ...base, present: { "bom:1:quantity": "5" } });

    // Save lands before the debounce fires: the pending write must die with it.
    act(() => result.current.clear());
    rerender({ ...base, present: {} });
    act(() => void vi.advanceTimersByTime(2000));
    act(() => void window.dispatchEvent(new Event("pagehide")));

    expect(stored()).toBeNull();
  });

  it("removes the key when the draft is emptied after a change", () => {
    const { result, rerender } = mount();
    act(() => result.current.touch());
    rerender({ ...base, present: { "bom:1:quantity": "5" } });
    act(() => void vi.advanceTimersByTime(500));
    expect(stored()).not.toBeNull();

    // Undo back to nothing.
    rerender({ ...base, present: {} });
    act(() => void vi.advanceTimersByTime(500));

    expect(stored()).toBeNull();
  });

  it("ignores a null user id and works once it arrives", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const { result, rerender } = mount({ userId: null });
    act(() => result.current.touch());
    rerender({ ...base, userId: null, present: { "bom:1:quantity": "5" } });
    act(() => void vi.advanceTimersByTime(2000));
    expect(setItem).not.toHaveBeenCalled();

    rerender({ ...base, userId: 3, present: { "bom:1:quantity": "5" } });
    act(() => void vi.advanceTimersByTime(500));

    expect(stored()?.drafts).toEqual({ "bom:1:quantity": "5" });
  });

  it("no draft write after logout", () => {
    const { result, rerender } = mount();
    act(() => result.current.touch());
    rerender({ ...base, present: { "bom:1:quantity": "5" } });

    // Logout: writes are switched off before the page is reloaded.
    disableDraftWrites();
    act(() => void vi.advanceTimersByTime(2000));
    act(() => void window.dispatchEvent(new Event("pagehide")));

    expect(
      window.localStorage.getItem(draftStorageKey(parts) as string),
    ).toBeNull();
  });
});

describe("the stored draft after a save", () => {
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider
        locale="vi"
        messages={{
          common: viCommon,
          estimate: viEstimate,
          modal: viModal,
          status: viStatus,
        }}
      >
        <NotificationProvider>{children}</NotificationProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );

  it("keeps what was typed while the save was in flight", () => {
    const { result } = renderHook(
      () => useEstimateEditor(7, 2, { ...base, canEdit: true }),
      { wrapper },
    );
    const quantity = { kind: "bom", id: 1, field: "quantity" } as const;
    act(() => result.current.setDraft(quantity, "3"));
    const sent = result.current.drafts;

    // In flight: the sent cell changes and a line is added.
    act(() => result.current.setDraft(quantity, "4"));
    act(() => result.current.setDrafts({ "new:-9:panelId": "1" }));
    act(() => result.current.resetDrafts(sent));
    act(() => void vi.advanceTimersByTime(2000));

    expect(stored()?.drafts).toEqual({
      "bom:1:quantity": "4",
      "new:-9:panelId": "1",
    });
  });
});
