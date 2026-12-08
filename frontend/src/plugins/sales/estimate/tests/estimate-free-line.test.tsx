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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import viCommon from "@/kernel/langs/vi/common.json";
import viEstimate from "@/kernel/langs/vi/estimate.json";

import { StockPermission } from "@plugins/inventory/stock/permissions/stock-permission.keys";
import { EstimateBomGrid } from "@plugins/sales/estimate/components/EstimateBomGrid";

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

const catalogLine = (id: number, itemId: number): EstimateBomLine => ({
  id,
  itemId,
  itemCode: `VT-${itemId}`,
  itemName: `Item ${itemId}`,
  itemBrand: null,
  itemUnit: "Cái",
  quantity: 2,
  unitCost: 1000,
  amount: 2000,
  note: null,
});

/** A material the engineer typed in: no catalog item, so no id and no code. */
const freeLine = (id: number): EstimateBomLine => ({
  id,
  itemId: null,
  itemCode: "",
  itemName: "Cap cable",
  itemBrand: null,
  itemUnit: "m",
  quantity: 3,
  unitCost: 0,
  amount: 0,
  note: null,
});

const panelOf = (bomLines: EstimateBomLine[]): EstimatePanel => ({
  id: 1,
  tag: "P-1",
  quantity: 1,
  unitCost: 0,
  total: 0,
  bomLines,
  costLines: [],
});

const addBomLine = vi.hoisted(() => ({ isPending: false, mutate: vi.fn() }));
const idle = { isPending: false, mutate: vi.fn() };
const editor = {
  drafts: {},
  setDraft: vi.fn(),
  commit: vi.fn(),
  edits: { addBomLine, updateBomLine: idle, deleteBomLine: idle },
  unsaved: false,
  dirty: false,
  failedKeys: new Set<string>(),
  busy: false,
} as unknown as EstimateEditor;

function renderGrid(shown: EstimatePanel, editable = false) {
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
        <EstimateBomGrid
          panel={shown}
          revisionPanels={[shown]}
          editor={editor}
          editable={editable}
        />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const availabilityCalls = () =>
  apiGet.mock.calls.filter(([url]) => url === "/inventory/stock/availability");

beforeEach(() => {
  vi.clearAllMocks();
  granted.value = new Set([StockPermission.availability]);
  apiGet.mockImplementation((url: string) =>
    url === "/inventory/stock/availability"
      ? Promise.resolve({
          data: [{ itemId: 501, onHand: 6, reserved: 1, available: 5 }],
        })
      : Promise.resolve({ data: { data: [], meta: { total: 0 } } }),
  );
});

afterEach(cleanup);

describe("EstimateBomGrid free-hand lines", () => {
  it("labels a line with no catalog item and leaves a catalog line unlabelled", () => {
    granted.value = new Set();
    renderGrid(panelOf([catalogLine(11, 501), freeLine(12)]));

    const label = screen.getByTestId("bom-not-in-catalog-12");
    expect(label).toHaveTextContent(viEstimate.bom.notInCatalog);
    expect(screen.queryByTestId("bom-not-in-catalog-11")).toBeNull();
    // The empty code reads as a dash, not as a blank cell.
    expect(screen.getByTestId("bom-code-12")).toHaveTextContent(
      viEstimate.emptyValue,
    );
    expect(screen.getByTestId("bom-code-11")).toHaveTextContent("VT-501");
  });

  it("sends only catalog ids to the stock read and shows dashes on the free line", async () => {
    renderGrid(panelOf([catalogLine(11, 501), freeLine(12)]));

    await waitFor(() => expect(availabilityCalls()).toHaveLength(1));
    expect(availabilityCalls()[0][1]).toEqual({ params: { itemIds: "501" } });
    await waitFor(() =>
      expect(screen.getByTestId("bom-stock-available-11")).toHaveTextContent(
        "5",
      ),
    );
    expect(screen.getByTestId("bom-stock-short-12")).toHaveTextContent(
      viEstimate.emptyValue,
    );
  });

  it("sends no stock request when every line is free-hand", () => {
    renderGrid(panelOf([freeLine(12)]));

    expect(availabilityCalls()).toHaveLength(0);
  });

  it("adds a free-hand line from its name and unit, with quantity 1 and no empty brand", () => {
    granted.value = new Set();
    renderGrid(panelOf([]), true);

    fireEvent.click(
      screen.getByRole("button", { name: viEstimate.bom.addFreeLine }),
    );
    fireEvent.change(screen.getByLabelText(viEstimate.bom.freeLine.name), {
      target: { value: "  Cap cable " },
    });
    fireEvent.change(screen.getByLabelText(viEstimate.bom.freeLine.unit), {
      target: { value: "m" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: viEstimate.bom.freeLine.add }),
    );

    expect(addBomLine.mutate).toHaveBeenCalledWith(
      {
        panelId: 1,
        data: { itemName: "Cap cable", itemUnit: "m", quantity: 1 },
      },
      expect.anything(),
    );
  });

  it("keeps the add button disabled until both a name and a unit are typed", () => {
    granted.value = new Set();
    renderGrid(panelOf([]), true);

    fireEvent.click(
      screen.getByRole("button", { name: viEstimate.bom.addFreeLine }),
    );
    const add = screen.getByRole("button", {
      name: viEstimate.bom.freeLine.add,
    });
    expect(add).toBeDisabled();

    fireEvent.change(screen.getByLabelText(viEstimate.bom.freeLine.name), {
      target: { value: "Cap cable" },
    });
    expect(add).toBeDisabled();

    fireEvent.change(screen.getByLabelText(viEstimate.bom.freeLine.unit), {
      target: { value: "   " },
    });
    expect(add).toBeDisabled();

    fireEvent.change(screen.getByLabelText(viEstimate.bom.freeLine.unit), {
      target: { value: "m" },
    });
    expect(add).toBeEnabled();
  });

  it("keeps the form and what was typed until the line is saved, then closes it", () => {
    granted.value = new Set();
    renderGrid(panelOf([]), true);
    fireEvent.click(
      screen.getByRole("button", { name: viEstimate.bom.addFreeLine }),
    );
    fireEvent.change(screen.getByLabelText(viEstimate.bom.freeLine.name), {
      target: { value: "Cap cable" },
    });
    fireEvent.change(screen.getByLabelText(viEstimate.bom.freeLine.unit), {
      target: { value: "m" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: viEstimate.bom.freeLine.add }),
    );

    // The save has not succeeded yet: the form and its text are still there.
    expect(screen.getByLabelText(viEstimate.bom.freeLine.name)).toHaveValue(
      "Cap cable",
    );

    const [, options] = addBomLine.mutate.mock.calls[0] as [
      unknown,
      { onSuccess: () => void },
    ];
    act(() => options.onSuccess());

    expect(screen.queryByLabelText(viEstimate.bom.freeLine.name)).toBeNull();
    expect(
      screen.getByRole("button", { name: viEstimate.bom.addFreeLine }),
    ).toBeInTheDocument();
  });

  it("sends a typed brand, trimmed", () => {
    granted.value = new Set();
    renderGrid(panelOf([]), true);
    fireEvent.click(
      screen.getByRole("button", { name: viEstimate.bom.addFreeLine }),
    );
    fireEvent.change(screen.getByLabelText(viEstimate.bom.freeLine.name), {
      target: { value: "Cap cable" },
    });
    fireEvent.change(screen.getByLabelText(viEstimate.bom.freeLine.unit), {
      target: { value: "m" },
    });
    fireEvent.change(screen.getByLabelText(viEstimate.bom.freeLine.brand), {
      target: { value: " LS " },
    });
    fireEvent.click(
      screen.getByRole("button", { name: viEstimate.bom.freeLine.add }),
    );

    expect(addBomLine.mutate).toHaveBeenCalledWith(
      {
        panelId: 1,
        data: {
          itemName: "Cap cable",
          itemUnit: "m",
          itemBrand: "LS",
          quantity: 1,
        },
      },
      expect.anything(),
    );
  });

  it("disables the add button while a line is being saved", () => {
    granted.value = new Set();
    addBomLine.isPending = true;
    try {
      renderGrid(panelOf([]), true);
      fireEvent.click(
        screen.getByRole("button", { name: viEstimate.bom.addFreeLine }),
      );
      fireEvent.change(screen.getByLabelText(viEstimate.bom.freeLine.name), {
        target: { value: "Cap cable" },
      });
      fireEvent.change(screen.getByLabelText(viEstimate.bom.freeLine.unit), {
        target: { value: "m" },
      });

      expect(
        screen.getByRole("button", { name: viEstimate.bom.freeLine.add }),
      ).toBeDisabled();
    } finally {
      addBomLine.isPending = false;
    }
  });

  it("offers no free-line form on a read-only grid", () => {
    granted.value = new Set();
    renderGrid(panelOf([freeLine(12)]), false);

    expect(
      screen.queryByRole("button", { name: viEstimate.bom.addFreeLine }),
    ).toBeNull();
  });
});
