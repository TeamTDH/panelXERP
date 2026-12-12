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

import type { EstimateEditor } from "@plugins/sales/estimate/hooks/useEstimateEditor";
import type {
  EstimateBomLine,
  EstimatePanel,
} from "@plugins/sales/estimate/types";
import type { ColumnFilters } from "@plugins/sales/estimate/utils/grid-filter";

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
const setDraftsCalls = vi.hoisted(() => ({ value: 0 }));

/** The grid as the page renders it for sales pricing: editable false, pricing true. */
function Harness() {
  const history = useDraftHistory();
  const [filters, setFilters] = React.useState<ColumnFilters>({});
  const [failed, setFailed] = React.useState<ReadonlySet<string>>(new Set());
  const editor = {
    drafts: history.drafts,
    setDraft: (field: DraftField, value: string) =>
      history.set(draftKey(field), value),
    setDrafts: (entries: Record<string, string>) => {
      setDraftsCalls.value += 1;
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
    failedKeys: failed,
    setFailedKeys: setFailed,
    busy: false,
  } as unknown as EstimateEditor;
  return (
    <>
      <button type="button" onClick={() => history.undo()}>
        undo
      </button>
      <button
        type="button"
        onClick={() => setFilters({ itemName: ["Item 3"] })}
      >
        filter
      </button>
      <pre data-testid="drafts">{JSON.stringify(history.drafts)}</pre>
      <EstimateBomGrid
        panel={panel}
        revisionPanels={[panel]}
        editor={editor}
        editable={false}
        pricing
        filters={filters}
        onFiltersChange={setFilters}
      />
    </>
  );
}

function renderGrid() {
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
        <Harness />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const costOf = (id: number) =>
  screen.getByLabelText(`Đơn giá VT-${id}`) as HTMLInputElement;
const drafts = () =>
  JSON.parse(screen.getByTestId("drafts").textContent ?? "{}") as Record<
    string,
    string
  >;

function pasteAt(input: HTMLElement, text: string) {
  act(() => input.focus());
  fireEvent.paste(input, { clipboardData: { getData: () => text } });
}

beforeEach(() => {
  vi.clearAllMocks();
  setDraftsCalls.value = 0;
  granted.value = new Set([ItemPermission.referencePriceRead]);
});

afterEach(cleanup);

describe("a reader without the price permission", () => {
  it("sees no price and copies none", () => {
    granted.value = new Set();
    const { container } = renderGrid();

    expect(screen.queryByLabelText("Đơn giá VT-1")).toBeNull();
    expect(screen.queryByText(viEstimate.bom.unitCost)).toBeNull();
    const setData = vi.fn();
    fireEvent.copy(container.querySelector("table") as HTMLElement, {
      clipboardData: { setData },
    });
    expect(setData).not.toHaveBeenCalled();
  });
});

describe("the unit cost column of the pricing grid", () => {
  it("pastes a column of costs into saved rows as one undo step", () => {
    renderGrid();

    pasteAt(costOf(1), "15000\n0\n1.500,5");

    expect(drafts()).toEqual({
      "bom:1:unitCost": "15000",
      "bom:2:unitCost": "0",
      "bom:3:unitCost": "1500.5",
    });
    expect(setDraftsCalls.value).toBe(1);
    fireEvent.click(screen.getByText("undo"));
    expect(drafts()).toEqual({});
  });

  it("fills a selected block with one pasted value", () => {
    renderGrid();
    act(() => costOf(1).focus());
    fireEvent.keyDown(costOf(1), { key: "ArrowDown", shiftKey: true });
    fireEvent.keyDown(costOf(1), { key: "ArrowDown", shiftKey: true });

    fireEvent.paste(costOf(1), { clipboardData: { getData: () => "42" } });

    expect(Object.values(drafts())).toEqual(["42", "42", "42"]);
    expect(setDraftsCalls.value).toBe(1);
  });

  it("fills the block with the value of the active cell on Ctrl+Enter", () => {
    renderGrid();
    pasteAt(costOf(1), "7000");
    act(() => costOf(1).focus());
    fireEvent.keyDown(costOf(1), { key: "ArrowDown", shiftKey: true });

    fireEvent.keyDown(costOf(1), { key: "Enter", ctrlKey: true });

    expect(drafts()["bom:2:unitCost"]).toBe("7000");
  });

  it.each(["1500.123", "-5", "abc", "1e3", "99999999999"])(
    "refuses %s: the cell is marked and nothing is drafted",
    (text) => {
      renderGrid();

      pasteAt(costOf(1), text);

      expect(drafts()).toEqual({});
      expect(costOf(1)).toHaveAttribute("aria-invalid", "true");
    },
  );

  it("takes a zero cost, which the server accepts", () => {
    renderGrid();

    pasteAt(costOf(1), "0");

    expect(drafts()).toEqual({ "bom:1:unitCost": "0" });
  });

  it("writes only unit costs: other columns of the pasted text are dropped", () => {
    renderGrid();

    pasteAt(costOf(1), "5000\tnote text\t9");

    expect(drafts()).toEqual({ "bom:1:unitCost": "5000" });
  });

  it("moves with Tab to the cost of the next row", () => {
    renderGrid();
    act(() => costOf(1).focus());

    fireEvent.keyDown(costOf(1), { key: "Tab" });

    expect(document.activeElement).toBe(costOf(2));
  });

  it("copies the selected costs with the decimal comma", () => {
    renderGrid();
    pasteAt(costOf(1), "1.500,5\n20");
    act(() => costOf(1).focus());
    fireEvent.keyDown(costOf(1), { key: "ArrowDown", shiftKey: true });
    const setData = vi.fn();

    fireEvent.copy(costOf(1), { clipboardData: { setData } });

    expect(setData).toHaveBeenCalledWith("text/plain", "1500,5\n20");
  });

  it("marks an empty cell inside a pasted block and drafts the others", () => {
    renderGrid();

    pasteAt(costOf(1), "5\n\n7");

    expect(drafts()).toEqual({
      "bom:1:unitCost": "5",
      "bom:3:unitCost": "7",
    });
    expect(costOf(2)).toHaveAttribute("aria-invalid", "true");
  });

  it("selects only the cost cell: the code cell is not painted and a drag onto another column adds nothing", () => {
    renderGrid();
    const costCell = costOf(1).closest("td") as HTMLElement;
    const quantityCell = costCell.previousElementSibling as HTMLElement;
    act(() => costOf(1).focus());

    fireEvent.mouseDown(costCell);
    fireEvent.mouseEnter(quantityCell);

    expect(screen.getByTestId("bom-code-1")).not.toHaveClass("bg-info-bg");
    expect(quantityCell).not.toHaveAttribute("data-selected");
    const setData = vi.fn();
    fireEvent.copy(costOf(1), { clipboardData: { setData } });
    expect(setData).toHaveBeenCalledWith("text/plain", "1000");
  });

  it("refuses a paste while a filter hides rows", () => {
    renderGrid();
    fireEvent.click(screen.getByText("filter"));

    pasteAt(costOf(3), "123");

    expect(drafts()).toEqual({});
    expect(
      screen.getByText(viEstimate.bom.filter.pasteDisabled),
    ).toBeInTheDocument();
  });

  it("keeps a row with a typed cost on screen under a filter that would hide it", () => {
    renderGrid();
    pasteAt(costOf(1), "123");

    fireEvent.click(screen.getByText("filter"));

    expect(costOf(1)).toBeInTheDocument();
    expect(costOf(3)).toBeInTheDocument();
    expect(screen.queryByLabelText("Đơn giá VT-2")).toBeNull();
  });
});
