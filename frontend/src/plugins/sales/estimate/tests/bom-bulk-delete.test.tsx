import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import viCommon from "@/kernel/langs/vi/common.json";
import viEstimate from "@/kernel/langs/vi/estimate.json";

import {
  EstimateBomGrid,
  requiredByItem,
} from "@plugins/sales/estimate/components/EstimateBomGrid";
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

const line = (id: number, itemId: number, brand: string): EstimateBomLine => ({
  id,
  itemId,
  itemCode: `VT-${id}`,
  itemName: `Item ${id}`,
  itemBrand: brand,
  itemUnit: "Cái",
  quantity: 2,
  unitCost: 1000,
  amount: 2000,
  note: null,
  cellColors: {},
});

// Lines 1 and 2 are the same catalog item (900); line 3 is another brand.
const panel: EstimatePanel = {
  id: 1,
  tag: "P-1",
  quantity: 3,
  unitCost: 0,
  total: 0,
  bomLines: [line(1, 900, "ABB"), line(2, 900, "ABB"), line(3, 901, "LS")],
  costLines: [],
};

const deleteBomLine = { isPending: false, mutate: vi.fn() };
const idle = { isPending: false, mutate: vi.fn() };

function Harness({
  filters,
  initial,
}: {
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
    removeDrafts: history.removeMany,
    commit: vi.fn(),
    edits: {
      addBomLine: idle,
      updateBomLine: idle,
      deleteBomLine,
      verifyBomLine: idle,
      saveCellColors: { ...idle, mutateAsync: vi.fn() },
    },
    unsaved: false,
    dirty: Object.keys(history.drafts).length > 0,
    failedKeys: new Set<string>(),
    busy: false,
  } as unknown as EstimateEditor;
  return (
    <>
      <button type="button" onClick={history.undo}>
        undo-step
      </button>
      <EstimateBomGrid
        panel={panel}
        revisionPanels={[panel]}
        editor={editor}
        editable
        filters={filters}
        onFiltersChange={filters ? vi.fn() : undefined}
      />
    </>
  );
}

function wrap(children: React.ReactNode) {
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
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const rowOf = (id: number) =>
  screen.getByTestId(`bom-code-${id}`).closest("tr") as HTMLElement;

afterEach(cleanup);

describe("bulk delete in the grid", () => {
  it("strikes a deleted row through, makes it read only and shows why", () => {
    wrap(<Harness initial={{ "del:2": "1" }} />);

    expect(rowOf(2).className).toContain("line-through");
    expect(
      (screen.getByLabelText("Số lượng VT-2") as HTMLInputElement).readOnly,
    ).toBe(true);
    expect(
      (screen.getByLabelText("Ghi chú VT-2") as HTMLInputElement).readOnly,
    ).toBe(true);
    expect(within(rowOf(2)).getByText(viEstimate.bom.deleted)).toBeTruthy();
    // The other rows are untouched.
    expect(rowOf(1).className).not.toContain("line-through");
    expect(
      (screen.getByLabelText("Số lượng VT-1") as HTMLInputElement).readOnly,
    ).toBe(false);
  });

  it("keeps a deleted row on screen under a filter that would hide it", () => {
    // Without the mark, a filter on ABB would hide the LS line 3.
    wrap(
      <Harness filters={{ itemBrand: ["ABB"] }} initial={{ "del:3": "1" }} />,
    );

    expect(screen.getByTestId("bom-code-3")).toBeTruthy();
  });

  it("does not ask, does not call the server and works with another draft", () => {
    wrap(<Harness initial={{ "bom:1:note": "typed" }} />);

    fireEvent.click(screen.getByLabelText("Xoá dòng VT-3"));

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(deleteBomLine.mutate).not.toHaveBeenCalled();
    expect(rowOf(3).dataset.deleted).toBe("true");
    expect(
      (screen.getByLabelText("Ghi chú VT-1") as HTMLInputElement).value,
    ).toBe("typed");
  });

  it("gives a line that is not saved a button that takes it out of the draft", () => {
    wrap(
      <Harness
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

    fireEvent.click(screen.getByLabelText("Xoá dòng NEW-1"));

    expect(screen.queryByLabelText("Số lượng NEW-1")).toBeNull();
    expect(deleteBomLine.mutate).not.toHaveBeenCalled();
  });
});

describe("a block with deleted rows", () => {
  const qty = (id: number) =>
    screen.getByLabelText(`Số lượng VT-${id}`) as HTMLInputElement;
  const cell = (id: number) => qty(id).closest("td") as HTMLElement;

  it("takes a pasted value on the live rows only", () => {
    wrap(<Harness initial={{ "del:2": "1" }} />);
    fireEvent.mouseDown(cell(1));
    fireEvent.mouseEnter(cell(3));
    fireEvent.mouseUp(cell(3));

    fireEvent.paste(qty(1), { clipboardData: { getData: () => "7" } });

    expect(qty(1).value).toBe("7");
    expect(qty(3).value).toBe("7");
    expect(qty(2).value).toBe("2");
  });

  it("lets the keyboard walk through a deleted row", () => {
    wrap(<Harness initial={{ "del:2": "1" }} />);
    qty(1).focus();

    fireEvent.keyDown(qty(1), { key: "ArrowDown" });
    expect(document.activeElement).toBe(qty(2));
    fireEvent.keyDown(qty(2), { key: "ArrowDown" });
    expect(document.activeElement).toBe(qty(3));
  });

  it("removes a new line and marks a saved one in one undo step", () => {
    wrap(
      <Harness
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
    // Select the new row (the last one) and line 3 above it, then delete both from the menu.
    fireEvent.mouseDown(cell(3));
    const newCell = screen
      .getByLabelText("Số lượng NEW-1")
      .closest("td") as HTMLElement;
    fireEvent.mouseEnter(newCell);
    fireEvent.mouseUp(newCell);
    fireEvent.contextMenu(cell(3));
    fireEvent.click(screen.getByRole("menuitem", { name: "Xoá dòng" }));

    expect(screen.queryByLabelText("Số lượng NEW-1")).toBeNull();
    expect(rowOf(3).dataset.deleted).toBe("true");

    fireEvent.click(screen.getByText("undo-step"));

    expect(screen.getByLabelText("Số lượng NEW-1")).toBeTruthy();
    expect(rowOf(3).dataset.deleted).toBeUndefined();
  });
});

describe("shortage and the flat view", () => {
  it("counts no need for a line marked for deletion", () => {
    const need = (drafts: Record<string, string>) =>
      requiredByItem([panel], drafts).get(900)?.toNumber() ?? 0;

    // Two lines of 2 each × 3 panels.
    expect(need({})).toBe(12);
    expect(need({ "del:2": "1" })).toBe(6);
    expect(need({ "del:1": "1", "del:2": "1" })).toBe(0);
  });

  it("strikes a deleted line through in the flat view too", () => {
    wrap(
      <EstimateFlatTable
        panels={[panel]}
        drafts={{ "del:2": "1" }}
        filters={{}}
        onFiltersChange={vi.fn()}
      />,
    );

    const row = (id: number) =>
      screen.getByTestId(`flat-code-${id}`).closest("tr") as HTMLElement;
    expect(row(2).className).toContain("line-through");
    expect(row(2).dataset.deleted).toBe("true");
    expect(row(1).className).not.toContain("line-through");
  });

  it("keeps a deleted line visible in the flat view under a filter", () => {
    wrap(
      <EstimateFlatTable
        panels={[panel]}
        drafts={{ "del:3": "1" }}
        filters={{ itemBrand: ["ABB"] }}
        onFiltersChange={vi.fn()}
      />,
    );

    expect(screen.getByTestId("flat-code-3")).toBeTruthy();
  });
});
