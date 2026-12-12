import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import React from "react";
import { describe, expect, it, vi } from "vitest";

import { NotificationProvider } from "@/kernel/core/contexts/NotificationContext";
import viCommon from "@/kernel/langs/vi/common.json";
import viEstimate from "@/kernel/langs/vi/estimate.json";
import viModal from "@/kernel/langs/vi/modal.json";
import viStatus from "@/kernel/langs/vi/status.json";

import { useDraftHistory } from "@plugins/sales/estimate/hooks/useDraftHistory";
import { useEstimateEditor } from "@plugins/sales/estimate/hooks/useEstimateEditor";
import {
  deleteKey,
  deletedLineIds,
  panelFigures,
} from "@plugins/sales/estimate/utils/estimate-drafts";
import { computePanelTotals } from "@plugins/sales/estimate/utils/estimate-totals";

import type { EstimatePanel } from "@plugins/sales/estimate/types";

const apiPatch = vi.hoisted(() => vi.fn());
vi.mock("@/kernel/core/api/api", () => ({
  default: {
    get: vi.fn().mockResolvedValue({ data: [] }),
    post: vi.fn(),
    patch: apiPatch,
    delete: vi.fn(),
  },
}));

/** Twenty cells as a paste of one column would fill them. */
const pasted = Object.fromEntries(
  Array.from({ length: 20 }, (_, n) => [
    `bom:${n + 1}:quantity`,
    String(n + 1),
  ]),
);

describe("useDraftHistory", () => {
  it("undo reverts a multi-cell set in one step", () => {
    const { result } = renderHook(() => useDraftHistory());

    act(() => result.current.set("bom:99:quantity", "5"));
    act(() => result.current.setMany(pasted));
    expect(Object.keys(result.current.drafts)).toHaveLength(21);

    act(() => result.current.undo());
    expect(result.current.drafts).toEqual({ "bom:99:quantity": "5" });

    act(() => result.current.redo());
    expect(Object.keys(result.current.drafts)).toHaveLength(21);

    // A new edit after undo drops the redo branch.
    act(() => result.current.undo());
    act(() => result.current.set("bom:2:note", "x"));
    expect(result.current.canRedo).toBe(false);
  });

  it("typing into one cell is one undo step", () => {
    const { result } = renderHook(() => useDraftHistory());

    act(() => result.current.set("bom:1:note", "k"));
    act(() => result.current.set("bom:1:note", "ki"));
    act(() => result.current.set("bom:1:note", "kie"));
    act(() => result.current.set("bom:2:note", "x"));
    act(() => result.current.set("bom:1:note", "kiem"));

    // One step for the whole first word, one for the other cell, one for coming back.
    act(() => result.current.undo());
    expect(result.current.drafts["bom:1:note"]).toBe("kie");
    act(() => result.current.undo());
    expect(result.current.drafts["bom:2:note"]).toBeUndefined();
    act(() => result.current.undo());
    expect(result.current.drafts).toEqual({});
    expect(result.current.canUndo).toBe(false);
  });

  it("reset ignores entries the save did not carry", () => {
    const { result } = renderHook(() => useDraftHistory());
    act(() => result.current.set("bom:1:quantity", "2"));
    act(() => result.current.set("panel:5:quantity", "4"));
    const sent = { "bom:1:quantity": "2" };

    act(() => result.current.reset(sent, (key) => key.startsWith("bom:")));

    expect(result.current.drafts).toEqual({ "panel:5:quantity": "4" });
  });

  it("reset clears each key still equal to what was sent and keeps the rest", () => {
    const { result } = renderHook(() => useDraftHistory());
    act(() => result.current.set("bom:1:quantity", "2"));
    act(() => result.current.set("bom:2:quantity", "3"));
    const sent = result.current.drafts;

    // While the save was in flight: one sent cell changed and a new one was typed.
    act(() => result.current.set("bom:1:quantity", "9"));
    act(() => result.current.set("bom:3:note", "later"));
    act(() => result.current.reset(sent));

    expect(result.current.drafts).toEqual({
      "bom:1:quantity": "9",
      "bom:3:note": "later",
    });
  });

  it("reset leaves no trail to undo back over what was saved", () => {
    const { result } = renderHook(() => useDraftHistory());
    act(() => result.current.set("bom:1:quantity", "2"));
    act(() => result.current.set("bom:2:quantity", "3"));
    const sent = result.current.drafts;
    act(() => result.current.set("bom:3:note", "later"));

    act(() => result.current.reset(sent));

    // One undo step is left (back to the empty draft), not one per saved edit that now changes
    // nothing: pressing Ctrl+Z after a save must not seem to do nothing.
    expect(result.current.canUndo).toBe(true);
    act(() => result.current.undo());
    expect(result.current.drafts).toEqual({});
    expect(result.current.canUndo).toBe(false);
  });

  it("reset keeps the redo trail of what was not saved and drops the saved keys from it", () => {
    const { result } = renderHook(() => useDraftHistory());
    act(() => result.current.set("bom:1:quantity", "2"));
    act(() => result.current.set("panel:5:quantity", "4"));
    act(() => result.current.set("panel:6:quantity", "7"));
    act(() => result.current.undo());
    const sent = { "bom:1:quantity": "2" };

    act(() => result.current.reset(sent, (key) => key.startsWith("bom:")));

    // The panel entries stay; the saved quantity is gone from every state.
    expect(result.current.drafts).toEqual({ "panel:5:quantity": "4" });
    act(() => result.current.redo());
    expect(result.current.drafts).toEqual({
      "panel:5:quantity": "4",
      "panel:6:quantity": "7",
    });
    expect(result.current.canRedo).toBe(false);
    act(() => result.current.undo());
    act(() => result.current.undo());
    expect(result.current.drafts).toEqual({});
    expect(result.current.canUndo).toBe(false);
  });

  it("reset drops what is left of a new line the save created", () => {
    const { result } = renderHook(() => useDraftHistory());
    act(() =>
      result.current.setMany({
        "new:-1:panelId": "1",
        "new:-1:itemId": "5",
        "new:-1:quantity": "2",
      }),
    );
    const sent = result.current.drafts;
    // Typed into the new line while it was being created.
    act(() => result.current.set("new:-1:quantity", "6"));

    act(() => result.current.reset(sent));

    // The line now exists on the server: a stray quantity without its panel would never go away.
    expect(result.current.drafts).toEqual({});
    expect(result.current.dirty).toBe(false);
  });

  it("reset drops a sent new line that was undone while the save was in flight", () => {
    const { result } = renderHook(() => useDraftHistory());
    act(() =>
      result.current.setMany({
        "new:-1:panelId": "1",
        "new:-1:itemId": "5",
        "new:-1:quantity": "2",
      }),
    );
    const sent = result.current.drafts;
    act(() => result.current.undo());

    act(() => result.current.reset(sent));

    // The server has the line: redo bringing it back would create it a second time.
    act(() => result.current.redo());
    expect(result.current.drafts).toEqual({});
    expect(result.current.canRedo).toBe(false);
  });

  it("reset clears everything when nothing changed after the send", () => {
    const { result } = renderHook(() => useDraftHistory());
    act(() => result.current.set("bom:1:quantity", "2"));
    const sent = result.current.drafts;

    act(() => result.current.reset(sent));

    expect(result.current.drafts).toEqual({});
    expect(result.current.dirty).toBe(false);
    expect(result.current.canUndo).toBe(false);
  });

  it("hydrate adds no undo step", () => {
    const { result } = renderHook(() => useDraftHistory());
    act(() => result.current.set("bom:9:note", "typed"));

    act(() => result.current.hydrate({ "bom:1:quantity": "5" }));

    expect(result.current.drafts).toEqual({ "bom:1:quantity": "5" });
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
    expect(result.current.dirty).toBe(true);
  });

  it("discard is not an undo step", () => {
    const { result } = renderHook(() => useDraftHistory());
    act(() => result.current.set("bom:1:quantity", "2"));
    act(() => result.current.discard("bom:1:quantity"));

    expect(result.current.drafts).toEqual({});
    act(() => result.current.undo());
    // Undo walks back over the typed value, never forward over the discarded save.
    expect(result.current.drafts).toEqual({});
  });
});

describe("useDraftHistory edge cases", () => {
  it("does not bring a saved value back through undo", () => {
    const { result } = renderHook(() => useDraftHistory());
    act(() => result.current.set("bom:1:quantity", "4"));
    act(() => result.current.set("bom:1:quantity", "5"));
    act(() => result.current.discard("bom:1:quantity"));

    act(() => result.current.undo());
    act(() => result.current.undo());
    expect(result.current.drafts).toEqual({});
  });

  it("makes no step for the same value and keeps at most 100", () => {
    const { result } = renderHook(() => useDraftHistory());
    act(() => result.current.set("a", "1"));
    act(() => result.current.set("a", "1"));
    act(() => result.current.undo());
    expect(result.current.canUndo).toBe(false);

    // One cell per step: typing into the same cell would merge into one.
    for (let n = 0; n < 150; n += 1) {
      act(() => result.current.set(`k${n}`, "1"));
    }
    for (let n = 0; n < 150; n += 1) act(() => result.current.undo());
    expect(result.current.canUndo).toBe(false);
    // 100 steps back from 150 entries leaves the oldest 50 (k0..k49): older steps were dropped.
    expect(Object.keys(result.current.drafts)).toHaveLength(50);
  });

  it("ignores undo and redo with nothing to step to", () => {
    const { result } = renderHook(() => useDraftHistory());
    act(() => result.current.undo());
    act(() => result.current.redo());
    expect(result.current.drafts).toEqual({});
  });
});

describe("removeMany and deletion marks", () => {
  it("removes keys and sets entries in the same undo step", () => {
    const { result } = renderHook(() => useDraftHistory());
    act(() => result.current.setMany({ "new:-1:panelId": "1" }));

    act(() => result.current.removeMany(["new:-1:panelId"], { "del:5": "1" }));
    expect(result.current.drafts).toEqual({ "del:5": "1" });

    act(() => result.current.undo());
    expect(result.current.drafts).toEqual({ "new:-1:panelId": "1" });
  });

  it("removes several keys as one undo step and redo removes them again", () => {
    const { result } = renderHook(() => useDraftHistory());
    act(() =>
      result.current.setMany({
        "new:-1:panelId": "1",
        "new:-1:quantity": "2",
        "bom:4:quantity": "7",
      }),
    );

    act(() => result.current.removeMany(["new:-1:panelId", "new:-1:quantity"]));
    expect(result.current.drafts).toEqual({ "bom:4:quantity": "7" });

    act(() => result.current.undo());
    expect(Object.keys(result.current.drafts)).toHaveLength(3);
    act(() => result.current.redo());
    expect(result.current.drafts).toEqual({ "bom:4:quantity": "7" });
  });

  it("does not merge a removal into the typing that came before it", () => {
    const { result } = renderHook(() => useDraftHistory());
    act(() => result.current.set("bom:1:note", "a"));
    act(() => result.current.set("bom:1:note", "ab"));

    act(() => result.current.removeMany(["bom:9:note"]));
    act(() => result.current.removeMany(["bom:1:note"]));
    act(() => result.current.undo());

    expect(result.current.drafts["bom:1:note"]).toBe("ab");
  });

  it("marks lines for deletion with one key each", () => {
    expect(deleteKey(11)).toBe("del:11");
    expect(
      deletedLineIds({ "del:11": "1", "del:12": "1", "bom:3:note": "x" }),
    ).toEqual([11, 12]);
  });
});

describe("panelFigures", () => {
  const panel = {
    id: 7,
    quantity: 1,
    bomLines: [{ id: 1, quantity: 2, unitCost: 1000 }],
    costLines: [],
  } as unknown as EstimatePanel;
  const total = (drafts: Record<string, string>) =>
    computePanelTotals(panelFigures(panel, drafts)).unitCost;

  it("panelFigures follows draft rows", () => {
    const { result } = renderHook(() => useDraftHistory());
    expect(total(result.current.drafts)).toBe(2000);

    act(() => result.current.set("bom:1:quantity", "5"));
    expect(total(result.current.drafts)).toBe(5000);

    // A new line of this panel counts before it is saved; one of another panel does not.
    act(() =>
      result.current.setMany({
        "new:-1:panelId": "7",
        "new:-1:quantity": "3",
        "new:-1:unitCost": "100",
        "new:-2:panelId": "8",
        "new:-2:quantity": "9",
        "new:-2:unitCost": "100",
      }),
    );
    expect(total(result.current.drafts)).toBe(5300);

    act(() => result.current.undo());
    expect(total(result.current.drafts)).toBe(5000);
    act(() => result.current.undo());
    expect(total(result.current.drafts)).toBe(2000);
  });

  it("leaves a line marked for deletion out of the figures", () => {
    const { result } = renderHook(() => useDraftHistory());
    act(() => result.current.set("bom:1:quantity", "5"));
    act(() => result.current.set(deleteKey(1), "1"));

    expect(total(result.current.drafts)).toBe(0);
    act(() => result.current.undo());
    expect(total(result.current.drafts)).toBe(5000);
  });
});

describe("useEstimateEditor panel quantity", () => {
  // A .ts file, so the providers are nested with createElement; their prop types demand children
  // inside the props, hence the loose component type.
  const Loose = (component: unknown) =>
    component as React.ComponentType<Record<string, unknown>>;
  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(
      Loose(QueryClientProvider),
      {
        client: new QueryClient({
          defaultOptions: { queries: { retry: false } },
        }),
      },
      React.createElement(
        Loose(NextIntlClientProvider),
        {
          locale: "vi",
          messages: {
            common: viCommon,
            estimate: viEstimate,
            modal: viModal,
            status: viStatus,
          },
        },
        React.createElement(Loose(NotificationProvider), null, children),
      ),
    );
  const field = { kind: "panel", id: 3, field: "quantity" } as const;

  it("keeps a typed panel quantity after the field is left, even a wrong one, and never saves it by itself", () => {
    apiPatch.mockClear();
    const { result } = renderHook(() => useEstimateEditor(7), { wrapper });

    for (const typed of ["0", "", "1.5", "4"]) {
      act(() => result.current.setDraft(field, typed));
      act(() => result.current.commit(field, 2));
      expect(result.current.drafts["panel:3:quantity"]).toBe(typed);
    }
    expect(apiPatch).not.toHaveBeenCalled();
  });

  it("removes drafts through removeDrafts", () => {
    const { result } = renderHook(() => useEstimateEditor(7), { wrapper });
    act(() => result.current.setDraft(field, "4"));

    act(() => result.current.removeDrafts(["panel:3:quantity"]));

    expect(result.current.drafts).toEqual({});
  });
});
