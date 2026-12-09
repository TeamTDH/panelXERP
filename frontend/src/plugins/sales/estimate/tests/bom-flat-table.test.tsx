import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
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

import { ItemPermission } from "@plugins/catalog/item/permissions/item-permission.keys";
import { StockPermission } from "@plugins/inventory/stock/permissions/stock-permission.keys";
import { EstimateEditor as EstimateEditorPage } from "@plugins/sales/estimate/components/EstimateEditor";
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

vi.mock("@/kernel/core/api/api", () => ({
  default: { get: apiGet, post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

vi.mock("@/kernel/core/auth/AuthContext", () => ({
  useAuth: () => ({
    can: (permission: string) => granted.value.has(permission),
    permissions: [...granted.value],
    user: { id: 21, role: "engineer" },
    logout: vi.fn(),
  }),
  useOptionalAuth: () => ({
    can: (permission: string) => granted.value.has(permission),
    permissions: [...granted.value],
  }),
}));

const line = (
  id: number,
  quantity: number,
  brand: string | null,
): EstimateBomLine => ({
  id,
  itemId: 500 + id,
  itemCode: `VT-${id}`,
  itemName: `Item ${id}`,
  itemBrand: brand,
  itemUnit: "Cái",
  quantity,
  unitCost: 1234,
  amount: quantity * 1234,
  note: null,
});

const panels: EstimatePanel[] = [
  {
    id: 1,
    tag: "P-1",
    quantity: 1,
    unitCost: 0,
    total: 0,
    bomLines: [line(1, 2, "ABB"), line(2, 3, "Schneider"), line(3, 4, "ABB")],
    costLines: [],
  },
  {
    id: 2,
    tag: "P-2",
    quantity: 1,
    unitCost: 0,
    total: 0,
    bomLines: [line(10, 1, "LS")],
    costLines: [],
  },
];

const idle = { isPending: false, mutate: vi.fn() };
const control = vi.hoisted(() => ({
  initial: undefined as Record<string, string> | undefined,
  drafts: () => "",
}));

function Page() {
  const history = useDraftHistory();
  const [seeded, setSeeded] = React.useState(false);
  if (!seeded && control.initial) {
    setSeeded(true);
    history.setMany(control.initial);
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
      verifyAll: idle,
      addPanel: idle,
      updatePanel: idle,
      deletePanel: idle,
      addCostLine: idle,
      updateCostLine: idle,
      deleteCostLine: idle,
    },
    unsaved: false,
    dirty: false,
    failedKeys: new Set<string>(),
    busy: false,
  } as unknown as EstimateEditor;
  return (
    <>
      <pre data-testid="drafts">{JSON.stringify(history.drafts)}</pre>
      <EstimateEditorPage
        revision={{ id: 70, panels, unverifiedAiCount: 0 } as never}
        editor={editor}
        editable
        pricing={false}
      />
    </>
  );
}

function renderPage() {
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
        <Page />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const drafts = () => screen.getByTestId("drafts").textContent;
const toFlat = () =>
  fireEvent.click(screen.getByRole("button", { name: "Gộp" }));
const toPanels = () =>
  fireEvent.click(screen.getByRole("button", { name: "Theo tủ" }));
const flatTable = () => screen.getByTestId("flat-table");
const flatCodes = () =>
  within(flatTable())
    .getAllByTestId(/^flat-code-/)
    .map((cell) => cell.textContent ?? "");

beforeEach(() => {
  vi.clearAllMocks();
  granted.value = new Set();
  control.initial = undefined;
  apiGet.mockResolvedValue({ data: [] });
});

afterEach(cleanup);

describe("flat table", () => {
  it("lists every line of every panel with its panel and cannot be edited", () => {
    renderPage();
    expect(screen.queryByTestId("flat-table")).toBeNull();

    toFlat();

    expect(flatCodes()).toEqual(["VT-1", "VT-2", "VT-3", "VT-10"]);
    expect(within(flatTable()).getByTestId("flat-panel-10").textContent).toBe(
      "P-2",
    );
    expect(within(flatTable()).getByTestId("flat-panel-1").textContent).toBe(
      "P-1",
    );
    // Reading only: no input, no paste target, no editing grid on the page.
    expect(flatTable().querySelectorAll("input,textarea").length).toBe(0);
    expect(screen.queryByLabelText("Số lượng VT-1")).toBeNull();
  });

  it("shows unsaved new lines and the quantities typed in", () => {
    control.initial = {
      "new:-1:panelId": "2",
      "new:-1:itemId": "501",
      "new:-1:itemCode": "NEW-1",
      "new:-1:itemName": "Pasted item",
      "new:-1:itemUnit": "Cái",
      "new:-1:quantity": "9",
    };
    renderPage();
    fireEvent.change(screen.getByLabelText("Số lượng VT-1"), {
      target: { value: "7" },
    });

    toFlat();

    expect(flatCodes()).toContain("NEW-1");
    expect(within(flatTable()).getByTestId("flat-quantity-1").textContent).toBe(
      "7",
    );
    expect(
      within(flatTable()).getByTestId("flat-quantity--1").textContent,
    ).toBe("9");
  });

  it("filters across panels and keeps its filters and the draft when switching", () => {
    renderPage();
    fireEvent.change(screen.getByLabelText("Số lượng VT-1"), {
      target: { value: "7" },
    });
    const before = drafts();
    toFlat();

    fireEvent.click(screen.getByRole("button", { name: "Lọc cột Hãng" }));
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Lọc theo Hãng" })).getByRole(
        "checkbox",
        { name: "LS" },
      ),
    );
    expect(flatCodes()).toEqual(["VT-1", "VT-10"]);

    // Back to the panels and again to the flat view: the filter and the draft are still there.
    toPanels();
    expect(screen.getByLabelText("Số lượng VT-1")).toBeTruthy();
    toFlat();
    expect(flatCodes()).toEqual(["VT-1", "VT-10"]);
    expect(drafts()).toBe(before);
  });

  it("hides the price columns without the price permission", () => {
    renderPage();
    toFlat();

    expect(within(flatTable()).queryByText("Đơn giá vốn")).toBeNull();
    expect(within(flatTable()).queryByText("Thành tiền")).toBeNull();
    // The unit cost 1.234 appears nowhere, and no filter button was made for a price column.
    expect(flatTable().textContent).not.toContain("1.234");
    expect(
      screen.queryByRole("button", { name: /Lọc cột (Đơn giá|Thành tiền)/ }),
    ).toBeNull();
  });

  it("shows the price columns to a reader who may see prices", () => {
    granted.value = new Set([ItemPermission.referencePriceRead]);
    renderPage();
    toFlat();

    expect(within(flatTable()).getByText("Đơn giá vốn")).toBeTruthy();
    expect(within(flatTable()).getByText("Thành tiền")).toBeTruthy();
    expect(within(flatTable()).getByTestId("flat-amount-1").textContent).toBe(
      "2.468",
    );
  });

  it("shows the same shortage as the grid", async () => {
    granted.value = new Set([StockPermission.availability]);
    apiGet.mockImplementation((url: string) =>
      url === "/inventory/stock/availability"
        ? Promise.resolve({
            data: [501, 502, 503, 510].map((itemId) => ({
              itemId,
              onHand: 6,
              reserved: 1,
              available: 5,
            })),
          })
        : Promise.resolve({ data: { data: [], meta: { total: 0 } } }),
    );
    renderPage();
    // 7 needed, 5 available: 2 short; the typed quantity counts, not the saved one.
    fireEvent.change(screen.getByLabelText("Số lượng VT-1"), {
      target: { value: "7" },
    });
    await waitFor(() =>
      expect(screen.getByTestId("bom-stock-short-1").textContent).toBe("2"),
    );

    toFlat();

    await waitFor(() =>
      expect(within(flatTable()).getByTestId("flat-short-1").textContent).toBe(
        "2",
      ),
    );
  });

  it("reads the stock of an unsaved line whose item no saved line has", async () => {
    granted.value = new Set([StockPermission.availability]);
    control.initial = {
      "new:-1:panelId": "1",
      "new:-1:itemId": "777",
      "new:-1:itemCode": "NEW-777",
      "new:-1:itemName": "Pasted item",
      "new:-1:itemUnit": "Cái",
      "new:-1:quantity": "3",
    };
    // Like the real route, answer only the ids that were asked for.
    apiGet.mockImplementation(
      (url: string, config?: { params?: { itemIds?: string } }) => {
        if (url !== "/inventory/stock/availability") {
          return Promise.resolve({ data: { data: [], meta: { total: 0 } } });
        }
        const asked = String(config?.params?.itemIds ?? "")
          .split(",")
          .map(Number);
        return Promise.resolve({
          data: [{ itemId: 777, onHand: 2, reserved: 1, available: 1 }].filter(
            (row) => asked.includes(row.itemId),
          ),
        });
      },
    );
    renderPage();

    // 3 needed, 1 available: 2 short, in the panel grid and in the flat table alike.
    await waitFor(() =>
      expect(screen.getByTestId("bom-stock-short--1").textContent).toBe("2"),
    );
    toFlat();
    await waitFor(() =>
      expect(within(flatTable()).getByTestId("flat-short--1").textContent).toBe(
        "2",
      ),
    );
  });
});
