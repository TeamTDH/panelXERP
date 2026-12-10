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
  revisionItemIds,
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

// Every permission: the Unit cost column is visible.
vi.mock("@/kernel/core/auth/AuthContext", () => ({
  useAuth: () => ({
    can: () => true,
    permissions: [],
    user: { id: 21, role: "engineer" },
    logout: vi.fn(),
  }),
  useOptionalAuth: () => ({ can: () => true, permissions: [] }),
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

// Lines 1 and 2 are the same catalog item (900); line 3 is another item and brand.
const panel: EstimatePanel = {
  id: 1,
  tag: "P-1",
  quantity: 3,
  unitCost: 0,
  total: 0,
  bomLines: [line(1, 900, "ABB"), line(2, 900, "ABB"), line(3, 901, "LS")],
  costLines: [],
};

/** Line 1 relinked to item 950: a new code, name, brand, unit and the price of that item. */
const relink = {
  "bom:1:itemId": "950",
  "bom:1:itemCode": "NEW-1",
  "bom:1:itemName": "Replacement",
  "bom:1:itemBrand": "Siemens",
  "bom:1:itemUnit": "Bộ",
  "bom:1:itemCost": "2500",
};

const idle = { isPending: false, mutate: vi.fn() };

function Harness({
  filters,
  initial,
}: {
  filters?: ColumnFilters;
  initial: Record<string, string>;
}) {
  const history = useDraftHistory();
  const [seeded, setSeeded] = React.useState(false);
  if (!seeded) {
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
      deleteBomLine: idle,
      verifyBomLine: idle,
      saveCellColors: { ...idle, mutateAsync: vi.fn() },
    },
    unsaved: false,
    dirty: true,
    failedKeys: new Set<string>(),
    busy: false,
  } as unknown as EstimateEditor;
  return (
    <EstimateBomGrid
      panel={panel}
      revisionPanels={[panel]}
      editor={editor}
      editable
      pricing
      filters={filters}
      onFiltersChange={filters ? vi.fn() : undefined}
    />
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

/** What a cell shows: the value of the field it holds, or its text. */
const text = (testId: string) => {
  const cell = screen.getByTestId(testId);
  return cell.querySelector("input")?.value ?? cell.textContent;
};

afterEach(cleanup);

describe("a line with a drafted identity", () => {
  it("shows the drafted code, name, brand and unit in the grid, and only on that line", () => {
    wrap(<Harness initial={relink} />);

    expect(text("bom-code-1")).toContain("NEW-1");
    expect(text("bom-name-1")).toContain("Replacement");
    expect(text("bom-code-2")).toContain("VT-2");
    expect(text("bom-name-2")).toContain("Item 2");
    const row = screen.getByTestId("bom-code-1").closest("tr") as HTMLElement;
    expect(row.dataset.identityChanged).toBe("true");
    expect(within(row).getByText("Siemens")).toBeTruthy();
    expect(within(row).getByText("Bộ")).toBeTruthy();
    expect(
      (screen.getByTestId("bom-code-2").closest("tr") as HTMLElement).dataset
        .identityChanged,
    ).toBeUndefined();
  });

  it("shows the same values in the flat view", () => {
    wrap(
      <EstimateFlatTable
        panels={[panel]}
        drafts={relink}
        filters={{}}
        onFiltersChange={vi.fn()}
      />,
    );

    expect(text("flat-code-1")).toContain("NEW-1");
    expect(text("flat-code-2")).toContain("VT-2");
    const row = screen.getByTestId("flat-code-1").closest("tr") as HTMLElement;
    expect(within(row).getByText("Replacement")).toBeTruthy();
  });

  it("moves the need to the new item and reads the stock of the new one", () => {
    const required = requiredByItem([panel], relink);

    // Line 2 keeps item 900 (2 × 3); line 1 left it for 950; line 3 stays on 901.
    expect(required.get(900)?.toNumber()).toBe(6);
    expect(required.get(950)?.toNumber()).toBe(6);
    expect(required.get(901)?.toNumber()).toBe(6);
    expect(revisionItemIds([panel], relink).sort()).toEqual([900, 901, 950]);
    // With no line left on item 900 it drops out of the stock read.
    expect(
      revisionItemIds([panel], { ...relink, "bom:2:itemId": "950" }),
    ).not.toContain(900);
  });

  it("keeps the changed row visible under a filter that would hide it", () => {
    wrap(<Harness filters={{ itemCode: ["VT-2"] }} initial={relink} />);

    expect(screen.getByTestId("bom-code-1")).toBeTruthy();
    expect(screen.getByTestId("bom-code-2")).toBeTruthy();
    expect(screen.queryByTestId("bom-code-3")).toBeNull();
  });

  it("lists the drafted code in the filter, and not the code nobody uses any more", () => {
    wrap(
      <Harness
        initial={{
          ...relink,
          "bom:2:itemId": "950",
          "bom:2:itemCode": "NEW-1",
        }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Lọc cột Mã" }));
    const popup = screen.getByRole("dialog", { name: "Lọc theo Mã" });
    const names = within(popup)
      .getAllByRole("checkbox")
      .map(
        (box) =>
          box.getAttribute("aria-label") ?? box.parentElement?.textContent,
      );
    expect(names).toContain("NEW-1");
    expect(names).toContain("VT-3");
    expect(names).not.toContain("VT-1");
    expect(names).not.toContain("VT-2");
  });

  it("shows the price of the new item in the Unit cost cell and counts it in the amount", () => {
    wrap(<Harness initial={relink} />);

    const input = screen.getByLabelText("Đơn giá NEW-1") as HTMLInputElement;
    expect(input.value.replace(/\D/g, "")).toBe("2500");
    // A line being relinked is priced by its new item, so the cell is not typed into.
    expect(input.readOnly).toBe(true);
    const row = screen.getByTestId("bom-code-1").closest("tr") as HTMLElement;
    // 2 × 2500
    expect(row.textContent?.replace(/\D/g, "")).toContain("5000");
    const other = screen.getByLabelText("Đơn giá VT-2") as HTMLInputElement;
    expect(other.readOnly).toBe(false);
  });
});
