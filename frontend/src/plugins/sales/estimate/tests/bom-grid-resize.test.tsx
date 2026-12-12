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
import { StockPermission } from "@plugins/inventory/stock/permissions/stock-permission.keys";
import { EstimateBomGrid } from "@plugins/sales/estimate/components/EstimateBomGrid";
import {
  clampWidth,
  DEFAULT_WIDTHS,
  MAX_WIDTH,
  MIN_WIDTH,
  readStoredWidths,
} from "@plugins/sales/estimate/hooks/useColumnWidths";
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

const granted = vi.hoisted(() => ({ value: new Set<string>() }));
const actor = vi.hoisted(() => ({
  value: { id: 21, role: "engineer" } as { id: number; role: string } | null,
}));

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
    can: (permission: string) => granted.value.has(permission),
    permissions: [...granted.value],
    user: actor.value,
    logout: vi.fn(),
  }),
  useOptionalAuth: () => ({ can: () => false, permissions: [] }),
}));

const line = (id: number): EstimateBomLine => ({
  id,
  itemId: 500 + id,
  itemCode: `VT-${id}`,
  itemName: `Item ${id}`,
  itemBrand: "ABB",
  itemUnit: "Cái",
  quantity: 2,
  unitCost: 1000,
  amount: 2000,
  note: null,
});

const panel: EstimatePanel = {
  id: 1,
  tag: "P-1",
  quantity: 1,
  unitCost: 0,
  total: 0,
  bomLines: [line(1), line(2)],
  costLines: [],
};

const idle = { isPending: false, mutate: vi.fn() };

function Harness({ editable = true }: { editable?: boolean }) {
  const history = useDraftHistory();
  const editor = {
    drafts: history.drafts,
    setDraft: (field: DraftField, value: string) =>
      history.set(draftKey(field), value),
    setDrafts: history.setMany,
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
    <EstimateBomGrid
      panel={panel}
      revisionPanels={[panel]}
      editor={editor}
      editable={editable}
    />
  );
}

function renderGrid(editable = true) {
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
        <Harness editable={editable} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const KEY = "estimate-grid-widths:21";
const handle = (column: string) =>
  screen.getByRole("separator", { name: `Đổi độ rộng cột ${column}` });
const brandCol = () =>
  document.querySelector("col[data-column='itemBrand']") as HTMLElement;

/** Drags a handle by `delta` px: mouse down, then move and release on the document. */
function drag(column: string, delta: number) {
  fireEvent.mouseDown(handle(column), { clientX: 200 });
  fireEvent.mouseMove(document, { clientX: 200 + delta });
  fireEvent.mouseUp(document);
}

beforeEach(() => {
  granted.value = new Set();
  localStorage.clear();
  actor.value = { id: 21, role: "engineer" };
});

afterEach(cleanup);

describe("readStoredWidths", () => {
  it("drops corrupt storage and out-of-range values", () => {
    expect(readStoredWidths(undefined)).toEqual({});

    localStorage.setItem(KEY, "{not json");
    expect(readStoredWidths(21)).toEqual({});

    localStorage.setItem(
      KEY,
      JSON.stringify({ itemBrand: "wide", note: 5, itemName: 9999, junk: 80 }),
    );
    // Words and unknown columns are ignored; numbers are clamped into range.
    expect(readStoredWidths(21)).toEqual({
      note: MIN_WIDTH,
      itemName: MAX_WIDTH,
    });
    expect(clampWidth(-3)).toBe(MIN_WIDTH);
    expect(clampWidth(Number.NaN)).toBe(MIN_WIDTH);
  });
});

describe("EstimateBomGrid column resize", () => {
  it("lays the table out with fixed default widths", () => {
    renderGrid();

    expect(
      (document.querySelector("table") as HTMLElement).style.tableLayout,
    ).toBe("fixed");
    expect(brandCol().style.width).toBe(`${DEFAULT_WIDTHS.itemBrand}px`);
  });

  it("resizes the dragged column and remembers it for the user", () => {
    renderGrid();

    drag("Hãng", 40);

    expect(brandCol().style.width).toBe(`${DEFAULT_WIDTHS.itemBrand + 40}px`);
    // The other columns kept theirs.
    expect(
      (document.querySelector("col[data-column='itemName']") as HTMLElement)
        .style.width,
    ).toBe(`${DEFAULT_WIDTHS.itemName}px`);
    expect(JSON.parse(localStorage.getItem(KEY) ?? "{}")).toEqual({
      itemBrand: DEFAULT_WIDTHS.itemBrand + 40,
    });
  });

  it("keeps a width inside 60 to 600 px", () => {
    renderGrid();

    drag("Hãng", -1000);
    expect(brandCol().style.width).toBe(`${MIN_WIDTH}px`);

    drag("Hãng", 9999);
    expect(brandCol().style.width).toBe(`${MAX_WIDTH}px`);
  });

  it("resizes with the arrow keys when the handle has the focus", () => {
    renderGrid();
    const separator = handle("Hãng");
    expect(separator.getAttribute("aria-valuenow")).toBe(
      String(DEFAULT_WIDTHS.itemBrand),
    );

    act(() => separator.focus());
    fireEvent.keyDown(separator, { key: "ArrowRight" });
    expect(brandCol().style.width).toBe(`${DEFAULT_WIDTHS.itemBrand + 10}px`);
    fireEvent.keyDown(separator, { key: "ArrowLeft" });
    fireEvent.keyDown(separator, { key: "ArrowLeft" });
    expect(brandCol().style.width).toBe(`${DEFAULT_WIDTHS.itemBrand - 10}px`);
  });

  it("goes back to the default on a double click", () => {
    renderGrid();
    drag("Hãng", 40);

    fireEvent.doubleClick(handle("Hãng"));

    expect(brandCol().style.width).toBe(`${DEFAULT_WIDTHS.itemBrand}px`);
    expect(JSON.parse(localStorage.getItem(KEY) ?? "{}")).toEqual({});
  });

  it("starts from the widths stored for this user and ignores corrupt ones", () => {
    localStorage.setItem(KEY, JSON.stringify({ itemBrand: 222 }));
    renderGrid();
    expect(brandCol().style.width).toBe("222px");
    cleanup();

    localStorage.setItem(KEY, "{broken");
    renderGrid();
    expect(brandCol().style.width).toBe(`${DEFAULT_WIDTHS.itemBrand}px`);
  });

  it("ignores a right click and lets go of a drag left behind on unmount", () => {
    const { unmount } = renderGrid();

    // A right click never starts a drag, so moving the mouse afterwards changes nothing.
    fireEvent.mouseDown(handle("Hãng"), { clientX: 200, button: 2 });
    fireEvent.mouseMove(document, { clientX: 260 });
    expect(brandCol().style.width).toBe(`${DEFAULT_WIDTHS.itemBrand}px`);

    // Leaving the page mid-drag removes the listeners: nothing is written afterwards.
    fireEvent.mouseDown(handle("Hãng"), { clientX: 200 });
    unmount();
    fireEvent.mouseMove(document, { clientX: 260 });
    expect(localStorage.length).toBe(0);
  });

  it("keeps one <col> for every header cell in every permission combination", () => {
    for (const stock of [false, true]) {
      for (const price of [false, true]) {
        for (const editable of [false, true]) {
          granted.value = new Set([
            ...(stock ? [StockPermission.availability] : []),
            ...(price ? [ItemPermission.referencePriceRead] : []),
          ]);
          renderGrid(editable);
          const table = document.querySelector("table") as HTMLElement;
          const expected =
            7 + (stock ? 3 : 0) + (price ? 2 : 0) + (editable ? 1 : 0);
          expect(table.querySelectorAll("col").length).toBe(expected);
          expect(table.querySelectorAll("thead th").length).toBe(expected);
          cleanup();
        }
      }
    }
  });

  it("stores nothing without a signed-in user", () => {
    actor.value = null;
    renderGrid();

    drag("Hãng", 40);

    // The width still follows the mouse, but no key is written to be shared by other users.
    expect(brandCol().style.width).toBe(`${DEFAULT_WIDTHS.itemBrand + 40}px`);
    expect(localStorage.length).toBe(0);
  });
});
