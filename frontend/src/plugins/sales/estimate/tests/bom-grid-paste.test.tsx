import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import viCommon from "@/kernel/langs/vi/common.json";
import viEstimate from "@/kernel/langs/vi/estimate.json";

import { ItemPermission } from "@plugins/catalog/item/permissions/item-permission.keys";
import { EstimateBomGrid } from "@plugins/sales/estimate/components/EstimateBomGrid";
import { useDraftHistory } from "@plugins/sales/estimate/hooks/useDraftHistory";
import {
  draftKey,
  type DraftField,
} from "@plugins/sales/estimate/utils/estimate-drafts";
import { parseQuantity } from "@plugins/sales/estimate/utils/grid-clipboard";

import type { EstimateEditor } from "@plugins/sales/estimate/hooks/useEstimateEditor";
import type {
  EstimateBomLine,
  EstimatePanel,
} from "@plugins/sales/estimate/types";

const granted = vi.hoisted(() => ({ value: new Set<string>() }));
const can = vi.hoisted(() =>
  vi.fn((permission: string) => granted.value.has(permission)),
);

vi.mock("@/kernel/core/api/api", () => ({
  default: {
    get: vi.fn().mockResolvedValue({ data: [] }),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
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

const line = (id: number, quantity: number): EstimateBomLine => ({
  id,
  itemId: 500 + id,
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
  bomLines: [line(1, 2), line(2, 3), line(3, 4)],
  costLines: [],
};

const idle = { isPending: false, mutate: vi.fn() };
/** Every `setDrafts` call, so a test can tell one undo step from several. */
const stepCalls = vi.hoisted(() => ({ value: 0 }));

function Harness({ pricing = false }: { pricing?: boolean }) {
  const history = useDraftHistory();
  const editor = {
    drafts: history.drafts,
    setDraft: (field: DraftField, value: string) =>
      history.set(draftKey(field), value),
    setDrafts: (entries: Record<string, string>) => {
      stepCalls.value += 1;
      history.setMany(entries);
    },
    undo: history.undo,
    commit: vi.fn(),
    edits: {
      addBomLine: idle,
      updateBomLine: idle,
      deleteBomLine: idle,
      verifyBomLine: idle,
    },
    unsaved: false,
    dirty: false,
    failedKeys: new Set<string>(),
    busy: false,
  } as unknown as EstimateEditor;
  return (
    <>
      <button type="button" onClick={() => history.undo()}>
        undo
      </button>
      <EstimateBomGrid
        panel={panel}
        revisionPanels={[panel]}
        editor={editor}
        editable
        pricing={pricing}
      />
    </>
  );
}

function renderGrid(pricing = false) {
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
        <Harness pricing={pricing} />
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

/** Pastes `text` while the first cell of the grid is active. */
function pasteAt(input: HTMLElement, text: string) {
  act(() => input.focus());
  fireEvent.paste(input, { clipboardData: { getData: () => text } });
}

beforeEach(() => {
  vi.clearAllMocks();
  stepCalls.value = 0;
  granted.value = new Set();
});

afterEach(cleanup);

describe("EstimateBomGrid clipboard", () => {
  it("pastes a TSV block", () => {
    renderGrid();

    // Three rows, two columns, from the first cell.
    pasteAt(quantityOf(1), "5\tfirst\n6\tsecond\n7\tthird");

    expect(quantityOf(1).value).toBe("5");
    expect(quantityOf(2).value).toBe("6");
    expect(quantityOf(3).value).toBe("7");
    expect(noteOf(1).value).toBe("first");
    expect(noteOf(3).value).toBe("third");
    // One paste is one undo step.
    expect(stepCalls.value).toBe(1);
    fireEvent.click(screen.getByText("undo"));
    expect(quantityOf(1).value).toBe("2");
    expect(noteOf(1).value).toBe("");
  });

  it("reads Vietnamese numbers", () => {
    expect(parseQuantity("1,5")).toBe(1.5);
    expect(parseQuantity("1.500,5")).toBe(1500.5);
    expect(parseQuantity("1.500")).toBe(1500);
    expect(parseQuantity("1.000.000")).toBe(1000000);
    expect(parseQuantity("\u00a01 500,25 ")).toBe(1500.25);
    expect(parseQuantity("0.5")).toBe(0.5);
    // A dot before the comma must group thousands.
    expect(parseQuantity("1.5,5")).toBeNull();
    expect(parseQuantity("1.50,5")).toBeNull();
    for (const refused of [
      "abc",
      "-1",
      "0",
      "1.000.001",
      "1,0001",
      "1,2,3",
      "",
    ]) {
      expect(parseQuantity(refused)).toBeNull();
    }

    renderGrid();
    pasteAt(quantityOf(1), "1,5\n1.500,5\n1.500");
    expect(quantityOf(1).value).toBe("1,5");
    expect(quantityOf(2).value).toBe("1.500,5");
    expect(quantityOf(3).value).toBe("1.500");
  });

  it("refuses bad numbers per cell", () => {
    renderGrid();

    pasteAt(quantityOf(1), "abc\n-1\n9");

    // The two bad cells keep their quantity and are marked; the good one is applied.
    expect(quantityOf(1).value).toBe("2");
    expect(quantityOf(2).value).toBe("3");
    expect(quantityOf(1).getAttribute("aria-invalid")).toBe("true");
    expect(quantityOf(2).getAttribute("aria-invalid")).toBe("true");
    expect(quantityOf(3).value).toBe("9");
    expect(screen.getByRole("status").textContent).toContain(
      "2 ô không hợp lệ",
    );
  });

  it("keeps quoted multi-line note", () => {
    renderGrid();

    pasteAt(quantityOf(1), '5\t"two\nlines, "" quoted"');

    // One cell, not two rows; the line break inside it becomes a space.
    expect(quantityOf(1).value).toBe("5");
    expect(noteOf(1).value).toBe('two lines, " quoted');
    expect(noteOf(2).value).toBe("");
  });

  it("ignores trailing empty row", () => {
    renderGrid();

    pasteAt(quantityOf(1), "5\r\n6\r\n");

    expect(quantityOf(1).value).toBe("5");
    expect(quantityOf(2).value).toBe("6");
    // Only two rows were pasted: the third keeps its quantity and nothing is reported.
    expect(quantityOf(3).value).toBe("4");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("reports skipped rows", () => {
    renderGrid();

    pasteAt(quantityOf(2), "5\n6\n7\n8");

    expect(quantityOf(2).value).toBe("5");
    expect(quantityOf(3).value).toBe("6");
    expect(screen.getByRole("status").textContent).toContain("Đã bỏ 2 dòng");
  });

  it("fills selection with one value", () => {
    renderGrid();
    act(() => quantityOf(1).focus());
    fireEvent.keyDown(quantityOf(1), { key: "ArrowDown", shiftKey: true });
    fireEvent.keyDown(quantityOf(1), { key: "ArrowDown", shiftKey: true });

    fireEvent.keyDown(quantityOf(1), { key: "Enter", ctrlKey: true });

    // Every selected cell of the column takes the active cell's quantity.
    expect(quantityOf(2).value).toBe("2");
    expect(quantityOf(3).value).toBe("2");

    // One value pasted over a selected block fills the block too.
    pasteAt(quantityOf(1), "8");
    expect(quantityOf(1).value).toBe("8");
    expect(quantityOf(2).value).toBe("8");
    expect(quantityOf(3).value).toBe("8");
  });

  it("copies the whole block after moving with the keyboard", () => {
    renderGrid();
    act(() => quantityOf(1).focus());
    // Moving into a cell selects its whole text, as a user's Tab does.
    fireEvent.keyDown(quantityOf(1), { key: "Tab" });
    fireEvent.keyDown(noteOf(1), { key: "Tab", shiftKey: true });
    fireEvent.keyDown(quantityOf(1), { key: "ArrowDown", shiftKey: true });
    const setData = vi.fn();

    fireEvent.copy(quantityOf(1), { clipboardData: { setData } });

    expect(setData).toHaveBeenCalledWith("text/plain", "2\n3");
  });

  it("copies a single cell whole, and only a part of its text natively", () => {
    renderGrid();
    act(() => quantityOf(1).focus());
    const setData = vi.fn();

    // Moving into a cell selects all of its text: that is the cell, copied as a block of one.
    quantityOf(1).setSelectionRange(0, quantityOf(1).value.length);
    fireEvent.copy(quantityOf(1), { clipboardData: { setData } });
    expect(setData).toHaveBeenCalledWith("text/plain", "2");

    // Part of the text picked inside the cell stays an ordinary copy.
    act(() => noteOf(1).focus());
    fireEvent.change(noteOf(1), { target: { value: "long note" } });
    noteOf(1).setSelectionRange(0, 4);
    setData.mockClear();
    const proceeded = fireEvent.copy(noteOf(1), { clipboardData: { setData } });
    expect(setData).not.toHaveBeenCalled();
    expect(proceeded).toBe(true);
  });

  it("leaves a paste into the unit cost field to that field", () => {
    granted.value = new Set([ItemPermission.referencePriceRead]);
    renderGrid(true);
    act(() => quantityOf(1).focus());
    const unitCost = screen.getByLabelText("Đơn giá VT-1");

    // The selection still points at the quantity cells, but this is not a grid cell.
    const proceeded = fireEvent.paste(unitCost, {
      clipboardData: { getData: () => "9" },
    });

    expect(proceeded).toBe(true);
    expect(quantityOf(1).value).toBe("2");
  });

  it("fills a three-decimal quantity without reading it as thousands", () => {
    renderGrid();
    pasteAt(quantityOf(1), "1,125");
    act(() => quantityOf(1).focus());
    fireEvent.keyDown(quantityOf(1), { key: "ArrowDown", shiftKey: true });

    fireEvent.keyDown(quantityOf(1), { key: "Enter", ctrlKey: true });

    expect(quantityOf(2).value).toBe("1,125");
    // The comma form goes to the clipboard.
    const setData = vi.fn();
    fireEvent.copy(quantityOf(1), { clipboardData: { setData } });
    expect(setData).toHaveBeenCalledWith("text/plain", "1,125\n1,125");
  });

  it("reports rows over the paste limit and leaves a note paste to the browser", () => {
    renderGrid();
    pasteAt(quantityOf(1), Array.from({ length: 250 }, () => "5").join("\n"));
    expect(screen.getByRole("status").textContent).toContain("Đã bỏ 247 dòng");

    // One word pasted into one note is a plain paste at the caret: the grid steps aside.
    act(() => noteOf(1).focus());
    const proceeded = fireEvent.paste(noteOf(1), {
      clipboardData: { getData: () => "word" },
    });
    expect(proceeded).toBe(true);
  });

  it("copy omits price columns without permission", () => {
    renderGrid();
    act(() => quantityOf(1).focus());
    fireEvent.keyDown(quantityOf(1), { key: "ArrowDown", shiftKey: true });
    fireEvent.keyDown(quantityOf(1), { key: "ArrowRight", shiftKey: true });
    const setData = vi.fn();

    fireEvent.copy(quantityOf(1), { clipboardData: { setData } });

    // Quantity and note only, with the decimal comma; the 1000 unit cost never appears.
    expect(setData).toHaveBeenCalledWith("text/plain", "2\t\n3\t");
    expect(setData.mock.calls[0][1]).not.toContain("1000");

    // AC-09 holds by construction here: only quantity and note cells can be selected, so no
    // price column can reach the clipboard. A task that makes price cells selectable must gate
    // them on the price permission and prove it; the check below is not that proof.
    // A reader who may see prices still copies only the selected cells.
    granted.value = new Set([ItemPermission.referencePriceRead]);
    setData.mockClear();
    fireEvent.copy(quantityOf(1), { clipboardData: { setData } });
    expect(setData.mock.calls[0][1]).not.toContain("1000");
  });

  it("copies all six columns of a block", () => {
    renderGrid();
    act(() => identity("code", 1).focus());
    for (let step = 0; step < 5; step += 1) {
      fireEvent.keyDown(identity("code", 1), {
        key: "ArrowRight",
        shiftKey: true,
      });
    }
    fireEvent.keyDown(identity("code", 1), {
      key: "ArrowDown",
      shiftKey: true,
    });
    const setData = vi.fn();

    fireEvent.copy(identity("code", 1), { clipboardData: { setData } });

    // Code, name, brand (empty), unit, quantity, note (empty); no price.
    expect(setData).toHaveBeenCalledWith(
      "text/plain",
      "VT-1\tItem 1\t\tCái\t2\t\nVT-2\tItem 2\t\tCái\t3\t",
    );
    expect(setData.mock.calls[0][1]).not.toContain("1000");
  });

  it("skips identity cells on paste and says how many", () => {
    renderGrid();

    // Text meant only for identity cells writes nothing, not even into the note.
    pasteAt(identity("code", 1), "X\tY\tZ\tW");
    expect(noteOf(1).value).toBe("");
    expect(quantityOf(1).value).toBe("2");
    expect(stepCalls.value).toBe(0);

    // One value into one identity cell is refused too, and counted.
    pasteAt(identity("brand", 1), "Acme");
    expect(noteOf(1).value).toBe("");
    expect(stepCalls.value).toBe(0);
    expect(screen.getByRole("status").textContent).toContain(
      "Đã bỏ qua 1 ô mã, tên, hãng, ĐVT",
    );

    pasteAt(identity("code", 1), "X\tY\tZ\tW\t7\tnote one");

    // Quantity and note take their values; the four identity cells are left alone.
    expect(quantityOf(1).value).toBe("7");
    expect(noteOf(1).value).toBe("note one");
    expect((identity("code", 1) as HTMLInputElement).value).toBe("VT-1");
    expect(identity("name", 1).textContent).toContain("Item 1");
    expect(screen.getByRole("status").textContent).toContain(
      "Đã bỏ qua 4 ô mã, tên, hãng, ĐVT",
    );
  });

  it("does not fill identity cells with Ctrl+Enter", () => {
    renderGrid();
    act(() => identity("code", 1).focus());
    fireEvent.keyDown(identity("code", 1), {
      key: "ArrowDown",
      shiftKey: true,
    });
    fireEvent.keyDown(identity("code", 1), {
      key: "ArrowDown",
      shiftKey: true,
    });

    fireEvent.keyDown(identity("code", 1), { key: "Enter", ctrlKey: true });

    expect(stepCalls.value).toBe(0);
    expect(noteOf(1).value).toBe("");
    expect(noteOf(2).value).toBe("");
    expect((identity("code", 2) as HTMLInputElement).value).toBe("VT-2");
    expect(screen.getByRole("status").textContent).toContain(
      "Đã bỏ qua 3 ô mã, tên, hãng, ĐVT",
    );
  });
});
