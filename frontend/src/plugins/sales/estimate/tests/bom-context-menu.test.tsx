import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import viCommon from "@/kernel/langs/vi/common.json";
import viEstimate from "@/kernel/langs/vi/estimate.json";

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
  brand = "ABB",
): EstimateBomLine => ({
  id,
  itemId: 500 + id,
  itemCode: `VT-${id}`,
  itemName: `Item ${id}`,
  itemBrand: brand,
  itemUnit: "Cái",
  quantity,
  unitCost: 1000,
  amount: quantity * 1000,
  note: null,
  cellColors: {},
});

const panel: EstimatePanel = {
  id: 1,
  tag: "P-1",
  quantity: 1,
  unitCost: 0,
  total: 0,
  bomLines: [line(1, 2), line(2, 3, "LS"), line(3, 4)],
  costLines: [],
};

const idle = { isPending: false, mutate: vi.fn() };
const deleteBomLine = { isPending: false, mutate: vi.fn() };
const saveCellColors = {
  isPending: false,
  mutate: vi.fn(),
  mutateAsync: vi.fn(),
};
const stepCalls = vi.hoisted(() => ({ value: 0 }));

function Harness({
  editable = true,
  filters,
  initial,
}: {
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
    setDrafts: (entries: Record<string, string>) => {
      stepCalls.value += 1;
      history.setMany(entries);
    },
    commit: vi.fn(),
    edits: {
      addBomLine: idle,
      updateBomLine: idle,
      deleteBomLine,
      verifyBomLine: idle,
      saveCellColors,
    },
    unsaved: false,
    // A draft makes the page dirty, like the real editor.
    dirty: Object.keys(history.drafts).length > 0,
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

function renderGrid(props: React.ComponentProps<typeof Harness> = {}) {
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
        <Harness {...props} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const quantityOf = (id: number) =>
  screen.getByLabelText(`Số lượng VT-${id}`) as HTMLInputElement;
const noteOf = (id: number) =>
  screen.getByLabelText(`Ghi chú VT-${id}`) as HTMLInputElement;
const cellOf = (input: HTMLElement) => input.closest("td") as HTMLElement;
const code = (id: number) => screen.getByTestId(`bom-code-${id}`);
const menu = () => screen.getByRole("menu");
const item = (name: string) => screen.getByRole("menuitem", { name });
const isDisabled = (element: HTMLElement) =>
  element.getAttribute("aria-disabled") === "true";
const writeText = vi.fn();

/** Selects quantity cells of the first `rows` lines with the mouse, then right-clicks the first. */
function openOnQuantities(rows: number) {
  fireEvent.mouseDown(cellOf(quantityOf(1)));
  if (rows > 1) fireEvent.mouseEnter(cellOf(quantityOf(rows)));
  fireEvent.mouseUp(cellOf(quantityOf(rows)));
  fireEvent.contextMenu(cellOf(quantityOf(1)));
}

beforeEach(() => {
  vi.clearAllMocks();
  stepCalls.value = 0;
  saveCellColors.mutateAsync.mockResolvedValue({});
  writeText.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
});

afterEach(cleanup);

describe("context menu", () => {
  it("opens on a right click with copy, fill down, colors and delete", () => {
    renderGrid();

    const proceeded = fireEvent.contextMenu(cellOf(quantityOf(1)));

    // The browser's own menu is replaced.
    expect(proceeded).toBe(false);
    expect(within(menu()).getAllByRole("menuitem").length).toBeGreaterThan(4);
    for (const name of ["Sao chép", "Điền xuống", "Xoá dòng", "Đỏ", "Bỏ màu"]) {
      expect(item(name)).toBeTruthy();
    }
    expect(screen.getByRole("group", { name: "Tô màu" })).toBeTruthy();
  });

  it("copies the selected block as tab-separated text and closes", async () => {
    renderGrid();
    // Quantity and note of the first two lines.
    fireEvent.mouseDown(cellOf(quantityOf(1)));
    fireEvent.mouseEnter(cellOf(noteOf(2)));
    fireEvent.contextMenu(cellOf(quantityOf(1)));

    fireEvent.click(item("Sao chép"));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith("2\t\n3\t"));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("fills the selected rows down from the top one in one undo step", () => {
    renderGrid();
    openOnQuantities(3);

    fireEvent.click(item("Điền xuống"));

    expect(quantityOf(2).value).toBe("2");
    expect(quantityOf(3).value).toBe("2");
    expect(stepCalls.value).toBe(1);
  });

  it("colors the selected cell through the color request", async () => {
    renderGrid();
    fireEvent.mouseDown(cellOf(quantityOf(2)));
    fireEvent.contextMenu(cellOf(quantityOf(2)));

    fireEvent.click(item("Đỏ"));

    await waitFor(() =>
      expect(saveCellColors.mutateAsync).toHaveBeenCalledWith({
        changes: [{ lineId: 2, column: "quantity", color: "red" }],
      }),
    );
  });

  it("opens the delete confirmation for the line under the cursor", () => {
    renderGrid();
    fireEvent.contextMenu(cellOf(quantityOf(2)));

    fireEvent.click(item("Xoá dòng"));

    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("VT-2");
    expect(deleteBomLine.mutate).not.toHaveBeenCalled();
  });

  it("keeps delete locked while a draft exists, also when it appears after the menu opened", () => {
    renderGrid();
    fireEvent.contextMenu(cellOf(quantityOf(2)));
    expect(isDisabled(item("Xoá dòng"))).toBe(false);

    // Typing into another cell makes a draft while the menu is still open.
    fireEvent.change(noteOf(3), { target: { value: "typed" } });

    expect(isDisabled(item("Xoá dòng"))).toBe(true);
    fireEvent.click(item("Xoá dòng"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(deleteBomLine.mutate).not.toHaveBeenCalled();
    // The reason is readable by a screen reader, not only a tooltip.
    const reason = document.getElementById(
      item("Xoá dòng").getAttribute("aria-describedby") ?? "",
    );
    expect(reason?.textContent).toContain("lưu");
  });

  it("does not delete a line that is not saved yet", () => {
    renderGrid({
      initial: {
        "new:-1:panelId": "1",
        "new:-1:itemId": "777",
        "new:-1:itemCode": "NEW-1",
        "new:-1:itemName": "Pasted item",
        "new:-1:itemUnit": "Cái",
        "new:-1:quantity": "9",
      },
    });
    fireEvent.contextMenu(cellOf(screen.getByLabelText("Số lượng NEW-1")));

    expect(isDisabled(item("Xoá dòng"))).toBe(true);
    fireEvent.click(item("Xoá dòng"));

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(deleteBomLine.mutate).not.toHaveBeenCalled();
  });

  it("turns fill down off for one row and while a filter hides rows", () => {
    const { unmount } = renderGrid();
    fireEvent.contextMenu(cellOf(quantityOf(1)));
    expect(isDisabled(item("Điền xuống"))).toBe(true);
    unmount();

    renderGrid({ filters: { itemBrand: ["ABB"] } });
    // Lines 1 and 3 are the two rows left on screen.
    fireEvent.mouseDown(cellOf(quantityOf(1)));
    fireEvent.mouseEnter(cellOf(quantityOf(3)));
    fireEvent.contextMenu(cellOf(quantityOf(1)));
    expect(isDisabled(item("Điền xuống"))).toBe(true);
    fireEvent.click(item("Điền xuống"));
    expect(stepCalls.value).toBe(0);
  });

  it("opens from the keyboard, moves with the arrows and returns the focus on Escape", () => {
    renderGrid();
    act(() => quantityOf(1).focus());
    fireEvent.keyDown(quantityOf(1), { key: "F10", shiftKey: true });
    const first = within(menu()).getAllByRole("menuitem")[0];
    expect(document.activeElement).toBe(first);

    fireEvent.keyDown(menu(), { key: "ArrowDown" });
    expect(document.activeElement).toBe(
      within(menu()).getAllByRole("menuitem")[1],
    );
    fireEvent.keyDown(menu(), { key: "Escape" });

    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(quantityOf(1));
  });

  it("opens nothing for a reader who cannot edit", () => {
    renderGrid({ editable: false });

    const proceeded = fireEvent.contextMenu(code(1));

    expect(proceeded).toBe(true);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("deletes the line under the cursor, not the first line of the selection", () => {
    renderGrid();
    fireEvent.mouseDown(cellOf(quantityOf(1)));
    fireEvent.mouseEnter(cellOf(quantityOf(3)));
    fireEvent.mouseUp(cellOf(quantityOf(3)));
    // A right click inside the selection keeps it, on line 2.
    fireEvent.mouseDown(cellOf(quantityOf(2)), { button: 2 });
    fireEvent.contextMenu(cellOf(quantityOf(2)));

    fireEvent.click(item("Xoá dòng"));

    expect(screen.getByRole("alertdialog").textContent).toContain("VT-2");
  });

  it("gives the focus back to the cell after a choice", async () => {
    renderGrid();
    act(() => quantityOf(1).focus());
    fireEvent.keyDown(quantityOf(1), { key: "F10", shiftKey: true });

    fireEvent.click(item("Sao chép"));

    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(document.activeElement).toBe(quantityOf(1));
  });

  it("keeps a refused item open and does nothing for it", () => {
    renderGrid();
    fireEvent.contextMenu(cellOf(quantityOf(1)));

    fireEvent.click(item("Điền xuống"));

    // One row selected: nothing to fill, and the reason stays on screen.
    expect(stepCalls.value).toBe(0);
    expect(screen.getByRole("menu")).toBeTruthy();
  });

  it("keeps the menu inside the window when it opens low", () => {
    Object.defineProperty(window, "innerHeight", {
      value: 800,
      configurable: true,
    });
    Object.defineProperty(window, "innerWidth", {
      value: 1200,
      configurable: true,
    });
    const box = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        const tall = this.getAttribute("role") === "menu";
        return {
          width: tall ? 220 : 0,
          height: tall ? 400 : 0,
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        } as DOMRect;
      });
    renderGrid();

    fireEvent.contextMenu(cellOf(quantityOf(1)), {
      clientX: 1100,
      clientY: 750,
    });

    // 750 + 400 would pass the bottom edge, 1100 + 220 the right one.
    expect(menu().style.top).toBe("400px");
    expect(menu().style.left).toBe("980px");
    box.mockRestore();
  });
});
