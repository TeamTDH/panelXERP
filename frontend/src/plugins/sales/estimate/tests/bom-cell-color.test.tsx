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
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import viCommon from "@/kernel/langs/vi/common.json";
import viEstimate from "@/kernel/langs/vi/estimate.json";

import { EstimateBomGrid } from "@plugins/sales/estimate/components/EstimateBomGrid";
import { EstimateFlatTable } from "@plugins/sales/estimate/components/EstimateFlatTable";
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
  brand: string,
  cellColors: Record<string, string> = {},
): EstimateBomLine => ({
  id,
  itemId: 500 + id,
  itemCode: `VT-${id}`,
  itemName: `Item ${id}`,
  itemBrand: brand,
  itemUnit: "Cái",
  quantity: 2,
  unitCost: 1000,
  amount: 2000,
  note: null,
  cellColors,
});

const panelOf = (lines: EstimateBomLine[]): EstimatePanel => ({
  id: 1,
  tag: "P-1",
  quantity: 1,
  unitCost: 0,
  total: 0,
  bomLines: lines,
  costLines: [],
});

const saveCellColors = {
  isPending: false,
  mutate: vi.fn(),
  mutateAsync: vi.fn(),
};
const idle = { isPending: false, mutate: vi.fn() };

function Harness({
  panel,
  editable = true,
  filters,
  initial,
}: {
  panel: EstimatePanel;
  editable?: boolean;
  filters?: ColumnFilters;
  initial?: Record<string, string>;
}) {
  const history = useDraftHistory();
  const [seeded, setSeeded] = React.useState(false);
  if (!seeded && initial) {
    setSeeded(true);
    history.setMany(initial);
  }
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
      saveCellColors,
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
      filters={filters}
      onFiltersChange={filters ? vi.fn() : undefined}
    />
  );
}

function renderUi(ui: React.ReactNode) {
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
        {ui}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const cell = (column: "code" | "name" | "brand" | "unit", id: number) =>
  screen.getByTestId(`bom-${column}-${id}`);
const quantityCell = (id: number) =>
  screen.getByLabelText(`Số lượng VT-${id}`).closest("td") as HTMLElement;
const noteCell = (id: number) =>
  screen.getByLabelText(`Ghi chú VT-${id}`).closest("td") as HTMLElement;
const colorButton = (name: string) =>
  screen.getByRole("button", { name }) as HTMLButtonElement;

beforeEach(() => {
  vi.clearAllMocks();
  saveCellColors.mutateAsync.mockResolvedValue({});
});

afterEach(cleanup);

describe("coloring cells on the grid", () => {
  it("colors the selected cells of saved lines in one request", async () => {
    renderUi(<Harness panel={panelOf([line(1, "ABB"), line(2, "LS")])} />);
    // Brand to quantity of line 1: brand, unit and quantity.
    fireEvent.mouseDown(cell("brand", 1));
    fireEvent.mouseEnter(quantityCell(1));

    fireEvent.click(colorButton("Đỏ"));

    await waitFor(() =>
      expect(saveCellColors.mutateAsync).toHaveBeenCalledTimes(1),
    );
    expect(saveCellColors.mutateAsync).toHaveBeenCalledWith({
      changes: [
        { lineId: 1, column: "itemBrand", color: "red" },
        { lineId: 1, column: "itemUnit", color: "red" },
        { lineId: 1, column: "quantity", color: "red" },
      ],
    });
  });

  it("clears the color of the selected cells", async () => {
    renderUi(<Harness panel={panelOf([line(1, "ABB", { note: "yellow" })])} />);
    fireEvent.mouseDown(noteCell(1));

    fireEvent.click(screen.getByRole("button", { name: "Bỏ màu" }));

    await waitFor(() =>
      expect(saveCellColors.mutateAsync).toHaveBeenCalledWith({
        changes: [{ lineId: 1, column: "note", color: null }],
      }),
    );
  });

  it("colors the line under the cursor when a filter hides other lines", async () => {
    renderUi(
      <Harness
        panel={panelOf([line(1, "ABB"), line(2, "LS"), line(3, "ABB")])}
        filters={{ itemBrand: ["ABB"] }}
      />,
    );
    // The second visible row is line 3, not line 2.
    fireEvent.mouseDown(cell("code", 3));

    fireEvent.click(colorButton("Xanh lá"));

    await waitFor(() =>
      expect(saveCellColors.mutateAsync).toHaveBeenCalledWith({
        changes: [{ lineId: 3, column: "itemCode", color: "green" }],
      }),
    );
  });

  it("does not color a line that is not saved yet, and says why", () => {
    renderUi(
      <Harness
        panel={panelOf([line(1, "ABB")])}
        initial={{
          "new:-1:panelId": "1",
          "new:-1:itemId": "777",
          "new:-1:itemCode": "NEW-1",
          "new:-1:itemName": "Pasted item",
          "new:-1:itemUnit": "Cái",
          "new:-1:quantity": "9",
        }}
      />,
    );
    // Only the new line is selected.
    fireEvent.mouseDown(cell("code", -1));

    fireEvent.click(colorButton("Vàng"));

    expect(saveCellColors.mutateAsync).not.toHaveBeenCalled();
    expect(screen.getByTestId("color-hint").textContent).toContain(
      "Lưu trước khi tô màu",
    );
  });

  it("sends the saved cells of a mixed selection and skips the new ones", async () => {
    renderUi(
      <Harness
        panel={panelOf([line(1, "ABB")])}
        initial={{
          "new:-1:panelId": "1",
          "new:-1:itemId": "777",
          "new:-1:itemCode": "NEW-1",
          "new:-1:itemName": "Pasted item",
          "new:-1:itemUnit": "Cái",
          "new:-1:quantity": "9",
        }}
      />,
    );
    // The code of the saved line down to the code of the new one.
    fireEvent.mouseDown(cell("code", 1));
    fireEvent.mouseEnter(cell("code", -1));

    fireEvent.click(colorButton("Cam"));

    await waitFor(() =>
      expect(saveCellColors.mutateAsync).toHaveBeenCalledWith({
        changes: [{ lineId: 1, column: "itemCode", color: "orange" }],
      }),
    );
    expect(screen.getByTestId("color-hint").textContent).toContain("1 ô");
  });

  it("splits a big selection into requests of at most 200 cells", async () => {
    const many = Array.from({ length: 40 }, (_, index) =>
      line(index + 1, "ABB"),
    );
    renderUi(<Harness panel={panelOf(many)} />);
    // All 40 rows by 6 columns: 240 cells.
    fireEvent.mouseDown(cell("code", 1));
    fireEvent.mouseEnter(noteCell(40));

    fireEvent.click(colorButton("Xám"));

    await waitFor(() =>
      expect(saveCellColors.mutateAsync).toHaveBeenCalledTimes(2),
    );
    const sizes = saveCellColors.mutateAsync.mock.calls.map(
      ([dto]) => (dto as { changes: unknown[] }).changes.length,
    );
    expect(sizes).toEqual([200, 40]);
  });

  it("stops after a refused request and shows no error of its own", async () => {
    saveCellColors.mutateAsync.mockRejectedValue(new Error("refused"));
    const many = Array.from({ length: 40 }, (_, index) =>
      line(index + 1, "ABB"),
    );
    renderUi(<Harness panel={panelOf(many)} />);
    fireEvent.mouseDown(cell("code", 1));
    fireEvent.mouseEnter(noteCell(40));

    fireEvent.click(colorButton("Đỏ"));

    await waitFor(() =>
      expect(saveCellColors.mutateAsync).toHaveBeenCalledTimes(1),
    );
    await act(async () => undefined);
    // The second request never went out; the toast of the mutation is the only message.
    expect(saveCellColors.mutateAsync).toHaveBeenCalledTimes(1);
  });

  it("shows the stored colors on the cells", () => {
    renderUi(
      <Harness
        panel={panelOf([line(1, "ABB", { itemBrand: "red", note: "gray" })])}
      />,
    );

    expect(cell("brand", 1).getAttribute("data-cell-color")).toBe("red");
    expect(cell("brand", 1).className).toContain("bg-red-200");
    expect(noteCell(1).getAttribute("data-cell-color")).toBe("gray");
    expect(cell("code", 1).getAttribute("data-cell-color")).toBeNull();
    expect(quantityCell(1).getAttribute("data-cell-color")).toBeNull();
  });

  it("offers no colors to a reader who cannot edit", () => {
    renderUi(
      <Harness
        panel={panelOf([line(1, "ABB", { itemBrand: "red" })])}
        editable={false}
      />,
    );

    expect(screen.queryByRole("button", { name: "Đỏ" })).toBeNull();
    expect(screen.queryByTestId("color-hint")).toBeNull();
    // The color itself is still shown to a reader.
    expect(cell("brand", 1).getAttribute("data-cell-color")).toBe("red");
  });

  it("keeps the color of a selected cell and marks the selection with a ring", () => {
    renderUi(
      <Harness panel={panelOf([line(1, "ABB", { itemBrand: "red" })])} />,
    );

    fireEvent.mouseDown(cell("brand", 1));

    expect(cell("brand", 1).className).toContain("bg-red-200");
    expect(cell("brand", 1).className).toContain("ring-2");
    // A selected cell with no color still shows the selection background.
    fireEvent.mouseDown(cell("unit", 1));
    expect(cell("unit", 1).className).toContain("bg-info-bg");
  });

  it("holds the place of the color bar before anything is selected", () => {
    renderUi(<Harness panel={panelOf([line(1, "ABB")])} />);
    const slot = screen.getByTestId("color-bar-slot");
    expect(
      screen.queryByRole("group", { name: "Tô màu ô đã chọn" }),
    ).toBeNull();

    fireEvent.mouseDown(cell("brand", 1));

    // The same element, so the table does not move when the bar appears.
    expect(screen.getByTestId("color-bar-slot")).toBe(slot);
    expect(slot.className).toContain("min-h-6");
    expect(
      screen.getByRole("group", { name: "Tô màu ô đã chọn" }),
    ).toBeTruthy();
  });

  it("keeps the browser from highlighting page text while cells are dragged over", () => {
    const { unmount } = renderUi(<Harness panel={panelOf([line(1, "ABB")])} />);
    expect(document.querySelector("table")?.className).toContain("select-none");
    unmount();

    // A reader has no cell selection, so the text stays selectable.
    renderUi(<Harness panel={panelOf([line(1, "ABB")])} editable={false} />);
    expect(document.querySelector("table")?.className).not.toContain(
      "select-none",
    );
  });
});

describe("colors in the flat table", () => {
  it("shows the stored colors of every panel's cells", () => {
    renderUi(
      <EstimateFlatTable
        panels={[
          panelOf([line(1, "ABB", { itemBrand: "blue", quantity: "orange" })]),
        ]}
        drafts={{}}
        filters={{}}
        onFiltersChange={vi.fn()}
      />,
    );

    const row = screen.getByTestId("flat-code-1").closest("tr") as HTMLElement;
    const colored = Array.from(row.querySelectorAll("[data-cell-color]")).map(
      (element) => element.getAttribute("data-cell-color"),
    );
    expect(colored).toEqual(["blue", "orange"]);
    expect(row.innerHTML).toContain("bg-blue-200");
  });
});
