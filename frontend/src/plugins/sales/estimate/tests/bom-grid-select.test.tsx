import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import React, { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import viCommon from "@/kernel/langs/vi/common.json";
import viEstimate from "@/kernel/langs/vi/estimate.json";

import { StockPermission } from "@plugins/inventory/stock/permissions/stock-permission.keys";
import { EstimateBomGrid } from "@plugins/sales/estimate/components/EstimateBomGrid";
import { useDraftHistory } from "@plugins/sales/estimate/hooks/useDraftHistory";
import {
  draftKey,
  type DraftField,
} from "@plugins/sales/estimate/utils/estimate-drafts";

import type { EstimateEditor } from "@plugins/sales/estimate/hooks/useEstimateEditor";
import type {
  EstimateBomLine,
  EstimatePanel,
} from "@plugins/sales/estimate/types";

const apiGet = vi.hoisted(() => vi.fn());
const granted = vi.hoisted(() => ({ value: new Set<string>() }));
const can = vi.hoisted(() =>
  vi.fn((permission: string) => granted.value.has(permission)),
);

vi.mock("@/kernel/core/api/api", () => ({
  default: { get: apiGet, post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

vi.mock("@/kernel/core/auth/AuthContext", () => ({
  useAuth: () => ({
    can,
    permissions: [...granted.value],
    user: { id: 21, role: "engineer" },
    logout: vi.fn(),
  }),
  useOptionalAuth: () => ({ can, permissions: [...granted.value] }),
}));

const line = (
  id: number,
  itemId: number,
  quantity: number,
): EstimateBomLine => ({
  id,
  itemId,
  itemCode: `VT-${id}`,
  itemName: `Item ${id}`,
  itemBrand: null,
  itemUnit: "Cái",
  quantity,
  unitCost: 1000,
  amount: quantity * 1000,
  note: null,
});

const panel: EstimatePanel = {
  id: 1,
  tag: "P-1",
  quantity: 1,
  unitCost: 0,
  total: 0,
  bomLines: [line(1, 501, 2), line(2, 502, 3), line(3, 503, 4)],
  costLines: [],
};

const updateBomLine = { isPending: false, mutate: vi.fn() };
const idle = { isPending: false, mutate: vi.fn() };

/** The grid on a real draft history, the way the page wires it. */
function Harness({ initial }: { initial?: Record<string, string> }) {
  const history = useDraftHistory();
  const { setMany } = history;
  useEffect(() => {
    if (initial) setMany(initial);
  }, [initial, setMany]);
  const editor = {
    drafts: history.drafts,
    setDraft: (field: DraftField, value: string) =>
      history.set(draftKey(field), value),
    commit: vi.fn(),
    edits: {
      addBomLine: idle,
      updateBomLine,
      deleteBomLine: idle,
      verifyBomLine: idle,
    },
    unsaved: false,
    dirty: false,
    failedKeys: new Set<string>(),
    busy: false,
  } as unknown as EstimateEditor;
  return (
    <EstimateBomGrid
      panel={panel}
      revisionPanels={[panel]}
      editor={editor}
      editable
    />
  );
}

function renderGrid(initial?: Record<string, string>) {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <NextIntlClientProvider
        locale="vi"
        messages={{ common: viCommon, estimate: viEstimate }}
      >
        <Harness initial={initial} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const quantityOf = (id: number) =>
  screen.getByLabelText(`Số lượng VT-${id}`) as HTMLInputElement;
const noteOf = (id: number) =>
  screen.getByLabelText(`Ghi chú VT-${id}`) as HTMLInputElement;
// The code of a saved line is a text field inside its cell: that field is the grid cell.
const identity = (column: "code" | "name" | "brand" | "unit", id: number) => {
  const cell = screen.getByTestId(`bom-${column}-${id}`);
  return cell.querySelector<HTMLElement>("input") ?? cell;
};
const selected = (element: HTMLElement) =>
  element.closest("td")?.getAttribute("data-selected") === "true";

beforeEach(() => {
  vi.clearAllMocks();
  granted.value = new Set();
  apiGet.mockResolvedValue({ data: [] });
});

afterEach(cleanup);

describe("EstimateBomGrid cell selection", () => {
  it("moves with Tab and arrows", () => {
    renderGrid();
    act(() => quantityOf(1).focus());

    fireEvent.keyDown(quantityOf(1), { key: "Tab" });
    expect(document.activeElement).toBe(noteOf(1));

    // Tab off the end of a row goes to the first cell (the code) of the next one.
    fireEvent.keyDown(noteOf(1), { key: "Tab" });
    expect(document.activeElement).toBe(identity("code", 2));
    for (const [from, to] of [
      [identity("code", 2), identity("name", 2)],
      [identity("name", 2), identity("brand", 2)],
      [identity("brand", 2), identity("unit", 2)],
      [identity("unit", 2), quantityOf(2)],
    ]) {
      fireEvent.keyDown(from, { key: "Tab" });
      expect(document.activeElement).toBe(to);
    }

    fireEvent.keyDown(quantityOf(2), { key: "Enter" });
    expect(document.activeElement).toBe(quantityOf(3));

    fireEvent.keyDown(quantityOf(3), { key: "ArrowUp" });
    expect(document.activeElement).toBe(quantityOf(2));

    fireEvent.keyDown(quantityOf(2), { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(identity("unit", 2));
  });

  it("selects the identity columns with the keyboard and the mouse", () => {
    renderGrid();
    act(() => identity("code", 1).focus());

    // Shift+Right grows the block over name, brand and unit; the active cell stays put.
    for (let step = 0; step < 3; step += 1) {
      fireEvent.keyDown(identity("code", 1), {
        key: "ArrowRight",
        shiftKey: true,
      });
    }
    for (const column of ["code", "name", "brand", "unit"] as const) {
      expect(selected(identity(column, 1))).toBe(true);
    }
    expect(selected(quantityOf(1))).toBe(false);
    expect(document.activeElement).toBe(identity("code", 1));

    // A drag from a unit cell to a note cell covers the cells between them.
    fireEvent.mouseDown(identity("unit", 2));
    fireEvent.mouseEnter(noteOf(3).closest("td") as HTMLElement);
    expect(selected(identity("unit", 3))).toBe(true);
    expect(selected(quantityOf(2))).toBe(true);
    expect(selected(identity("code", 3))).toBe(false);
  });

  it("extends selection with Shift+arrow", () => {
    renderGrid();
    act(() => quantityOf(1).focus());

    fireEvent.keyDown(quantityOf(1), { key: "ArrowDown", shiftKey: true });
    fireEvent.keyDown(quantityOf(1), { key: "ArrowRight", shiftKey: true });

    // A 2 × 2 block: rows 1 and 2, both columns; row 3 stays out.
    for (const element of [
      quantityOf(1),
      noteOf(1),
      quantityOf(2),
      noteOf(2),
    ]) {
      expect(selected(element)).toBe(true);
    }
    expect(selected(quantityOf(3))).toBe(false);
    expect(selected(noteOf(3))).toBe(false);
    // The keyboard focus did not move.
    expect(document.activeElement).toBe(quantityOf(1));
  });

  it("selects a dragged block and a shift-clicked block", () => {
    renderGrid();
    const cell = (element: HTMLElement) => element.closest("td") as HTMLElement;

    fireEvent.mouseDown(cell(quantityOf(1)));
    fireEvent.mouseEnter(cell(noteOf(2)));
    expect(selected(noteOf(2))).toBe(true);
    expect(selected(quantityOf(2))).toBe(true);
    expect(selected(quantityOf(3))).toBe(false);

    // After the button is released, hovering no longer grows the block.
    fireEvent.mouseUp(cell(noteOf(2)));
    fireEvent.mouseEnter(cell(noteOf(3)));
    expect(selected(noteOf(3))).toBe(false);

    fireEvent.mouseDown(cell(noteOf(3)), { shiftKey: true });
    expect(selected(noteOf(3))).toBe(true);
    expect(selected(quantityOf(1))).toBe(true);
  });

  it("note edit stays in draft", () => {
    renderGrid();

    fireEvent.change(noteOf(1), { target: { value: "to check" } });
    fireEvent.blur(noteOf(1));

    expect(noteOf(1).value).toBe("to check");
    expect(updateBomLine.mutate).not.toHaveBeenCalled();
  });

  it("shortage follows draft quantity", async () => {
    granted.value = new Set([StockPermission.availability]);
    apiGet.mockImplementation((url: string) =>
      url === "/inventory/stock/availability"
        ? Promise.resolve({
            data: [
              { itemId: 501, onHand: 6, reserved: 1, available: 5 },
              { itemId: 502, onHand: 6, reserved: 1, available: 5 },
              { itemId: 503, onHand: 6, reserved: 1, available: 5 },
            ],
          })
        : Promise.resolve({ data: { data: [], meta: { total: 0 } } }),
    );
    renderGrid();
    await waitFor(() =>
      expect(screen.getByTestId("bom-stock-short-1").textContent).toBe("0"),
    );

    fireEvent.change(quantityOf(1), { target: { value: "7" } });

    await waitFor(() =>
      expect(screen.getByTestId("bom-stock-short-1").textContent).toBe("2"),
    );
  });

  it("lists unsaved new lines and counts them", async () => {
    renderGrid({
      "new:-1:panelId": "1",
      "new:-1:itemId": "501",
      "new:-1:itemCode": "NEW-1",
      "new:-1:itemName": "Pasted item",
      "new:-1:itemUnit": "Cái",
      "new:-1:quantity": "9",
    });

    await act(async () => undefined);
    expect(screen.getByText("Pasted item")).toBeTruthy();
    expect(screen.getByText("Mới")).toBeTruthy();
    expect(
      (screen.getByLabelText("Số lượng NEW-1") as HTMLInputElement).value,
    ).toBe("9");
  });
});
