import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useDraftHistory } from "@plugins/sales/estimate/hooks/useDraftHistory";
import { panelFigures } from "@plugins/sales/estimate/utils/estimate-drafts";
import { computePanelTotals } from "@plugins/sales/estimate/utils/estimate-totals";

import type { EstimatePanel } from "@plugins/sales/estimate/types";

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

  it("reset only when sent snapshot matches", () => {
    const { result } = renderHook(() => useDraftHistory());
    act(() => result.current.set("bom:1:quantity", "2"));
    const sent = result.current.drafts;

    // Typed while the save was in flight: the reset must not wipe it.
    act(() => result.current.set("bom:1:quantity", "3"));
    act(() => result.current.reset(sent));
    expect(result.current.drafts).toEqual({ "bom:1:quantity": "3" });

    const sentNow = result.current.drafts;
    act(() => result.current.reset(sentNow));
    expect(result.current.drafts).toEqual({});
    expect(result.current.dirty).toBe(false);
    expect(result.current.canUndo).toBe(false);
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
});
