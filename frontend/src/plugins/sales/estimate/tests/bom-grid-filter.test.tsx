import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import React, { useEffect, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import viCommon from "@/kernel/langs/vi/common.json";
import viEstimate from "@/kernel/langs/vi/estimate.json";

import { EstimateBomGrid } from "@plugins/sales/estimate/components/EstimateBomGrid";
import { EstimateEditor as EstimateEditorPage } from "@plugins/sales/estimate/components/EstimateEditor";
import { useDraftHistory } from "@plugins/sales/estimate/hooks/useDraftHistory";
import {
  draftKey,
  type DraftField,
} from "@plugins/sales/estimate/utils/estimate-drafts";
import {
  filterRows,
  type ColumnFilters,
} from "@plugins/sales/estimate/utils/grid-filter";

import type { EstimateEditor } from "@plugins/sales/estimate/hooks/useEstimateEditor";
import type {
  EstimateBomLine,
  EstimatePanel,
} from "@plugins/sales/estimate/types";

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
    can: () => false,
    permissions: [],
    user: { id: 21, role: "engineer" },
    logout: vi.fn(),
  }),
  useOptionalAuth: () => ({ can: () => false, permissions: [] }),
}));

const line = (
  id: number,
  quantity: number,
  brand: string | null,
  unit = "Cái",
): EstimateBomLine => ({
  id,
  itemId: 500 + id,
  itemCode: `VT-${id}`,
  itemName: `Item ${id}`,
  itemBrand: brand,
  itemUnit: unit,
  quantity,
  unitCost: 1000,
  amount: quantity * 1000,
  note: null,
});

const panels: Record<number, EstimatePanel> = {
  1: {
    id: 1,
    tag: "P-1",
    quantity: 1,
    unitCost: 0,
    total: 0,
    bomLines: [
      line(1, 2, "ABB"),
      line(2, 3, "Schneider", "Bộ"),
      line(3, 4, "ABB"),
    ],
    costLines: [],
  },
  2: {
    id: 2,
    tag: "P-2",
    quantity: 1,
    unitCost: 0,
    total: 0,
    bomLines: [line(10, 1, "LS")],
    costLines: [],
  },
};

const idle = { isPending: false, mutate: vi.fn() };
const stepCalls = vi.hoisted(() => ({ value: 0 }));
const control = vi.hoisted(() => ({
  setFilters: (_filters: ColumnFilters) => {},
  initial: undefined as Record<string, string> | undefined,
}));

function Harness() {
  const history = useDraftHistory();
  const [panelId, setPanelId] = useState(1);
  const [filtersByPanel, setFiltersByPanel] = useState<
    Record<number, ColumnFilters>
  >({});
  const [seeded, setSeeded] = useState(false);
  if (!seeded && control.initial) {
    setSeeded(true);
    history.setMany(control.initial);
  }
  // The test reaches the page's own setter through this holder; set after render, not during.
  useEffect(() => {
    control.setFilters = (next) =>
      setFiltersByPanel((current) => ({ ...current, [panelId]: next }));
  }, [panelId]);
  const editor = {
    drafts: history.drafts,
    setDraft: (field: DraftField, value: string) =>
      history.set(draftKey(field), value),
    setDrafts: (entries: Record<string, string>) => {
      stepCalls.value += 1;
      history.setMany(entries);
    },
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
      <button type="button" onClick={() => setPanelId(2)}>
        to-panel-2
      </button>
      <button type="button" onClick={() => setPanelId(1)}>
        to-panel-1
      </button>
      <pre data-testid="drafts">{JSON.stringify(history.drafts)}</pre>
      <EstimateBomGrid
        key={panelId}
        panel={panels[panelId]}
        revisionPanels={[panels[1], panels[2]]}
        editor={editor}
        editable
        filters={filtersByPanel[panelId] ?? {}}
        onFiltersChange={(next) =>
          setFiltersByPanel((current) => ({ ...current, [panelId]: next }))
        }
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

const quantityOf = (id: number) =>
  screen.getByLabelText(`Số lượng VT-${id}`) as HTMLInputElement;
const noteOf = (id: number) =>
  screen.getByLabelText(`Ghi chú VT-${id}`) as HTMLInputElement;
const codes = () =>
  screen
    .getAllByTestId(/^bom-code-/)
    .map((cell) => cell.querySelector("input")?.value ?? cell.textContent ?? "")
    .sort();
const drafts = () => screen.getByTestId("drafts").textContent;

/** Ticks `value` in the filter popup of a column, opening the popup first. */
function tick(column: string, value: string) {
  const open = screen.getByRole("button", { name: `Lọc cột ${column}` });
  if (open.getAttribute("aria-expanded") !== "true") fireEvent.click(open);
  const popup = screen.getByRole("dialog", { name: `Lọc theo ${column}` });
  fireEvent.click(within(popup).getByRole("checkbox", { name: value }));
}

beforeEach(() => {
  vi.clearAllMocks();
  stepCalls.value = 0;
  control.initial = undefined;
});

afterEach(cleanup);

describe("filterRows", () => {
  const rows = [
    { line: line(1, 2, "ABB"), isNew: false },
    { line: line(2, 3, "Schneider"), isNew: false },
    { line: { ...line(-1, 0, "Other"), id: -1 }, isNew: true },
  ];

  it("combines columns with AND and always keeps new rows", () => {
    expect(
      filterRows(rows, { itemBrand: ["ABB"] }).map((row) => row.line.id),
    ).toEqual([1, -1]);
    expect(
      filterRows(rows, { itemBrand: ["ABB"], quantity: ["3"] }).map(
        (row) => row.line.id,
      ),
    ).toEqual([-1]);
    // A row the caller keeps (one with an unsaved edit) stays even when its saved value is filtered out.
    expect(
      filterRows(rows, { itemBrand: ["ABB"] }, (row) => row.line.id === 2).map(
        (row) => row.line.id,
      ),
    ).toEqual([1, 2, -1]);
  });
});

describe("EstimateBomGrid column filter", () => {
  it("shows only the rows that match every active column", () => {
    renderGrid();
    expect(codes()).toEqual(["VT-1", "VT-2", "VT-3"]);
    const before = drafts();

    tick("Hãng", "ABB");
    expect(codes()).toEqual(["VT-1", "VT-3"]);

    // A second column narrows further (AND).
    tick("Số lượng", "4");
    expect(codes()).toEqual(["VT-3"]);
    // Filtering is a view: the draft did not change.
    expect(drafts()).toBe(before);
  });

  it("keeps new draft rows and rows with an unsaved edit visible", () => {
    control.initial = {
      "new:-1:panelId": "1",
      "new:-1:itemId": "501",
      "new:-1:itemCode": "NEW-1",
      "new:-1:itemName": "Pasted item",
      "new:-1:itemUnit": "Cái",
      "new:-1:quantity": "9",
    };
    renderGrid();
    // The reader types into a Schneider row, then filters the column down to ABB.
    fireEvent.change(quantityOf(2), { target: { value: "5" } });

    tick("Hãng", "ABB");

    // NEW-1 has no brand and VT-2 is Schneider: one is new, the other holds an unsaved edit.
    expect(codes()).toEqual(["NEW-1", "VT-1", "VT-2", "VT-3"]);

    // Rows with no edit follow the filter: Schneider alone hides the two ABB rows.
    act(() => control.setFilters({ itemBrand: ["Schneider"] }));
    expect(codes()).toEqual(["NEW-1", "VT-2"]);
  });

  it("keeps the popup open while its list of values scrolls", () => {
    renderGrid();
    fireEvent.click(screen.getByRole("button", { name: "Lọc cột Hãng" }));
    const popup = screen.getByRole("dialog", { name: "Lọc theo Hãng" });

    fireEvent.scroll(within(popup).getAllByRole("checkbox")[0]);
    expect(screen.queryByRole("dialog")).not.toBeNull();

    // The page scrolling under the popup closes it.
    fireEvent.scroll(window);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("clears the selection when a filter changes", () => {
    renderGrid();
    fireEvent.mouseDown(quantityOf(1).closest("td") as HTMLElement);
    fireEvent.mouseEnter(noteOf(3).closest("td") as HTMLElement);
    expect(
      document.querySelectorAll("td[data-selected='true']").length,
    ).toBeGreaterThan(0);

    tick("Hãng", "ABB");

    expect(document.querySelectorAll("td[data-selected='true']").length).toBe(
      0,
    );
    // A copy made now has no stale block to read from the rows that moved.
    const setData = vi.fn();
    fireEvent.copy(quantityOf(3), { clipboardData: { setData } });
    expect(setData).not.toHaveBeenCalled();
  });

  it("copies only the visible rows", () => {
    renderGrid();
    tick("Hãng", "ABB");
    act(() => quantityOf(1).focus());
    fireEvent.keyDown(quantityOf(1), { key: "ArrowDown", shiftKey: true });
    const setData = vi.fn();

    fireEvent.copy(quantityOf(1), { clipboardData: { setData } });

    // Rows 1 and 3 are the two visible ones; the hidden Schneider row is not in the copy.
    expect(setData).toHaveBeenCalledWith("text/plain", "2\n4");
  });

  it("turns paste and fill off while a filter is active", () => {
    renderGrid();
    tick("Hãng", "ABB");
    const before = drafts();
    act(() => noteOf(1).focus());

    // The browser's own paste into the note would reach the draft through onChange.
    const proceeded = fireEvent.paste(noteOf(1), {
      clipboardData: { getData: () => "line one\nline two" },
    });
    expect(proceeded).toBe(false);
    expect(noteOf(1).value).toBe("");
    expect(screen.getByRole("status").textContent).toContain(
      "bỏ lọc để dán hoặc điền loạt",
    );

    // Ctrl+Enter fills nothing either.
    act(() => quantityOf(1).focus());
    fireEvent.keyDown(quantityOf(1), { key: "ArrowDown", shiftKey: true });
    fireEvent.keyDown(quantityOf(1), { key: "Enter", ctrlKey: true });

    expect(stepCalls.value).toBe(0);
    expect(drafts()).toBe(before);
    expect(quantityOf(3).value).toBe("4");
  });

  it("pastes again once the filter is cleared", () => {
    renderGrid();
    tick("Hãng", "ABB");
    act(() => control.setFilters({}));
    act(() => quantityOf(1).focus());

    fireEvent.paste(quantityOf(1), { clipboardData: { getData: () => "7" } });

    // One paste, one undo step, and the hint of the filter is gone.
    expect(stepCalls.value).toBe(1);
    expect(quantityOf(1).value).toBe("7");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("keeps each panel's filters when the tab changes and comes back", () => {
    renderGrid();
    tick("Hãng", "ABB");
    expect(codes()).toEqual(["VT-1", "VT-3"]);

    fireEvent.click(screen.getByText("to-panel-2"));
    expect(codes()).toEqual(["VT-10"]);
    fireEvent.click(screen.getByText("to-panel-1"));

    expect(codes()).toEqual(["VT-1", "VT-3"]);
  });

  it("keeps the filters of the editor page across a change of panel tab", () => {
    function Page() {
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
          verifyAll: idle,
          addPanel: idle,
          updatePanel: idle,
          deletePanel: idle,
        },
        unsaved: false,
        dirty: false,
        failedKeys: new Set<string>(),
        busy: false,
      } as unknown as EstimateEditor;
      return (
        <EstimateEditorPage
          revision={
            {
              id: 70,
              panels: [panels[1], panels[2]],
              unverifiedAiCount: 0,
            } as never
          }
          editor={editor}
          editable
          pricing={false}
        />
      );
    }
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <NextIntlClientProvider
          locale="vi"
          messages={{ common: viCommon, estimate: viEstimate }}
        >
          <Page />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );

    tick("Hãng", "ABB");
    expect(codes()).toEqual(["VT-1", "VT-3"]);

    fireEvent.click(screen.getByRole("tab", { name: /P-2/ }));
    expect(codes()).toEqual(["VT-10"]);
    fireEvent.click(screen.getByRole("tab", { name: /P-1/ }));

    // The grid of panel 1 was unmounted and mounted again: the page kept its filter.
    expect(codes()).toEqual(["VT-1", "VT-3"]);
  });

  it("closes the popup with Escape and returns the focus to its button", () => {
    renderGrid();
    const open = screen.getByRole("button", { name: "Lọc cột Hãng" });
    expect(open.getAttribute("aria-haspopup")).toBe("dialog");
    expect(open.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(open);
    expect(open.getAttribute("aria-expanded")).toBe("true");
    const popup = screen.getByRole("dialog", { name: "Lọc theo Hãng" });
    fireEvent.keyDown(popup, { key: "Escape" });

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(open);
  });

  it("lists the distinct saved values and searches them", () => {
    renderGrid();
    fireEvent.click(screen.getByRole("button", { name: "Lọc cột Hãng" }));
    const popup = screen.getByRole("dialog", { name: "Lọc theo Hãng" });
    expect(
      within(popup)
        .getAllByRole("checkbox")
        .map((box) => box.getAttribute("aria-label")),
    ).toEqual(["ABB", "Schneider"]);

    fireEvent.change(within(popup).getByRole("searchbox"), {
      target: { value: "sch" },
    });
    expect(within(popup).getAllByRole("checkbox").length).toBe(1);
  });
});
