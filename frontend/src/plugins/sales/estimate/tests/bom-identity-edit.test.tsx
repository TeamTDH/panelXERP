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

import { toBulkPayload } from "@plugins/sales/estimate/components/BomSaveBar";
import { EstimateBomGrid } from "@plugins/sales/estimate/components/EstimateBomGrid";
import { useDraftHistory } from "@plugins/sales/estimate/hooks/useDraftHistory";
import {
  draftKey,
  type DraftField,
} from "@plugins/sales/estimate/utils/estimate-drafts";

import type { Item } from "@plugins/catalog/item/types";
import type { EstimateEditor } from "@plugins/sales/estimate/hooks/useEstimateEditor";
import type {
  EstimateBomLine,
  EstimatePanel,
  EstimateRevision,
} from "@plugins/sales/estimate/types";

const fetchPage = vi.hoisted(() => vi.fn());
const resolveCode = vi.hoisted(() => vi.fn());
const fetchItem = vi.hoisted(() => vi.fn());
// Only the search and the lookup are replaced: the item picker of the grid needs the rest of the gateway.
vi.mock("@plugins/catalog/_shared/gateways/item-gateway", async (original) => ({
  ...(await original<object>()),
  fetchItemPickerPage: fetchPage,
  resolveItemPickerCode: resolveCode,
  fetchItemPickerItem: fetchItem,
}));

vi.mock("@/kernel/core/api/api", () => ({
  default: {
    get: vi.fn().mockResolvedValue({ data: [] }),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

// Every permission, so the reference price is readable.
vi.mock("@/kernel/core/auth/AuthContext", () => ({
  useAuth: () => ({
    can: () => true,
    permissions: [],
    user: { id: 21, role: "engineer" },
    logout: vi.fn(),
  }),
  useOptionalAuth: () => ({ can: () => true, permissions: [] }),
}));

const catalogItem = (
  id: number,
  code: string,
  extra: Partial<Item> = {},
): Item =>
  ({
    id,
    code,
    name: `Name ${code}`,
    brand: "ABB",
    unit: "Bộ",
    group: "other",
    referencePrice: 2500,
    ...extra,
  }) as Item;

const CATALOG = [catalogItem(501, "ABB-1"), catalogItem(502, "ABB-2")];

const line = (overrides: Partial<EstimateBomLine>): EstimateBomLine => ({
  id: 1,
  itemId: 101,
  itemCode: "VT-1",
  itemName: "Item 1",
  itemBrand: "Acme",
  itemUnit: "Cái",
  quantity: 2,
  unitCost: 1000,
  amount: 2000,
  note: null,
  cellColors: {},
  ...overrides,
});

// Lines 1 and 2 have catalog items; line 3 is a free line.
const panel: EstimatePanel = {
  id: 1,
  tag: "P-1",
  quantity: 1,
  unitCost: 0,
  total: 0,
  bomLines: [
    line({ id: 1 }),
    line({ id: 2, itemId: 102, itemCode: "VT-2", itemName: "Item 2" }),
    line({
      id: 3,
      itemId: null,
      itemCode: "",
      itemName: "Cable",
      itemBrand: "Old brand",
      itemUnit: "m",
    }),
  ],
  costLines: [],
};

const idle = { isPending: false, mutate: vi.fn() };
const control = { undo: (): void => undefined };

function Harness({ initial }: { initial?: Record<string, string> }) {
  const history = useDraftHistory();
  const [failed] = React.useState<ReadonlySet<string>>(new Set());
  const [seeded, setSeeded] = React.useState(false);
  if (!seeded && initial) {
    setSeeded(true);
    history.setMany(initial);
  }
  React.useEffect(() => {
    control.undo = history.undo;
  });
  const editor = {
    drafts: history.drafts,
    setDraft: (field: DraftField, value: string) =>
      history.set(draftKey(field), value),
    setDrafts: history.setMany,
    removeDrafts: history.removeMany,
    discardDrafts: (keys: readonly string[]) => keys.forEach(history.discard),
    commit: vi.fn(),
    edits: {
      addBomLine: idle,
      updateBomLine: idle,
      deleteBomLine: idle,
      verifyBomLine: idle,
      saveCellColors: { ...idle, mutateAsync: vi.fn() },
    },
    unsaved: false,
    dirty: Object.keys(history.drafts).length > 0,
    failedKeys: failed,
    busy: false,
  } as unknown as EstimateEditor;
  return (
    <>
      <EstimateBomGrid
        panel={panel}
        revisionPanels={[panel]}
        editor={editor}
        editable
      />
      <pre data-testid="drafts">{JSON.stringify(history.drafts)}</pre>
    </>
  );
}

function renderGrid(initial?: Record<string, string>) {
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
        <Harness initial={initial} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const drafts = (): Record<string, string> =>
  JSON.parse(screen.getByTestId("drafts").textContent ?? "{}");
const codeInput = (name: string) =>
  screen.getByLabelText(`Mã ${name}`) as HTMLInputElement;
const type = (input: HTMLElement, value: string) =>
  fireEvent.change(input, { target: { value } });
const revision = {
  updatedAt: "x",
  panels: [panel],
} as unknown as EstimateRevision;

beforeEach(() => {
  vi.clearAllMocks();
  resolveCode.mockImplementation((code: string) => {
    const hit = CATALOG.find(
      (entry) => entry.code.toUpperCase() === code.toUpperCase(),
    );
    return hit
      ? Promise.resolve(hit)
      : Promise.reject({ isAxiosError: true, response: { status: 404 } });
  });
  fetchItem.mockImplementation((id: number) =>
    Promise.resolve(CATALOG.find((entry) => entry.id === id)),
  );
  fetchPage.mockImplementation(({ search }: { search?: string }) =>
    Promise.resolve({
      data: CATALOG.filter((entry) =>
        entry.code.toUpperCase().includes((search ?? "").toUpperCase()),
      ),
    }),
  );
});
afterEach(cleanup);

describe("the Code cell of a saved line", () => {
  it("suggests items and writes the choice into the draft as one undo step", async () => {
    renderGrid();
    const input = codeInput("VT-1");

    type(input, "ABB");
    const option = await screen.findByRole("option", { name: /ABB-1/ });
    fireEvent.mouseDown(option);

    expect(drafts()).toEqual({
      "bom:1:itemId": "501",
      "bom:1:itemCode": "ABB-1",
      "bom:1:itemName": "Name ABB-1",
      "bom:1:itemBrand": "ABB",
      "bom:1:itemUnit": "Bộ",
      "bom:1:itemCost": "2500",
    });
    // The choice is one step: one Undo leaves the typed text, not a half-written identity.
    act(() => control.undo());
    expect(drafts()).not.toHaveProperty("bom:1:itemId");
    expect(drafts()).not.toHaveProperty("bom:1:itemName");
  });

  it("applies an exact code on blur without picking a suggestion", async () => {
    renderGrid();
    const input = codeInput("VT-1");

    type(input, "abb-2");
    fireEvent.blur(input);

    await waitFor(() => expect(drafts()["bom:1:itemId"]).toBe("502"));
    expect(drafts()["bom:1:itemCode"]).toBe("ABB-2");
    expect(drafts()).not.toHaveProperty("bom:1:lookup");
  });

  it("marks a code the catalog does not know, keeps the text and blocks Save", async () => {
    renderGrid();
    const input = codeInput("VT-1");

    type(input, "ZZZ");
    fireEvent.blur(input);

    await waitFor(() =>
      expect(input.getAttribute("aria-invalid")).toBe("true"),
    );
    expect(input.value).toBe("ZZZ");
    expect(drafts()["bom:1:itemCode"]).toBe("ZZZ");
    expect(drafts()).not.toHaveProperty("bom:1:lookup");
    expect(screen.getByText(viEstimate.bom.unknownCode)).toBeTruthy();
    // Save sends nothing while the cell holds a code with no item behind it.
    expect(toBulkPayload(drafts(), revision).invalidKeys).toEqual([
      "bom:1:itemCode",
    ]);
  });

  it("sets the lookup flag while the code is looked up and clears it after", async () => {
    let answer: (value: unknown) => void = () => undefined;
    resolveCode.mockImplementation(
      () => new Promise((resolve) => (answer = resolve)),
    );
    renderGrid();
    const input = codeInput("VT-1");

    type(input, "ABB-1");
    fireEvent.blur(input);
    await waitFor(() => expect(drafts()["bom:1:lookup"]).toBe("1"));

    await act(async () => answer(CATALOG[0]));

    await waitFor(() => expect(drafts()["bom:1:itemId"]).toBe("501"));
    expect(drafts()).not.toHaveProperty("bom:1:lookup");
  });

  it("drops the answer of a lookup that the reader typed over", async () => {
    let answer: (value: unknown) => void = () => undefined;
    resolveCode.mockImplementation(
      () => new Promise((resolve) => (answer = resolve)),
    );
    renderGrid();
    const input = codeInput("VT-1");

    type(input, "ABB-1");
    fireEvent.blur(input);
    await waitFor(() => expect(drafts()["bom:1:lookup"]).toBe("1"));
    // Back in the cell before the answer comes: the old answer must not relink the line.
    type(input, "ABB-1x");
    await act(async () => answer(CATALOG[0]));

    expect(drafts()).toEqual({ "bom:1:itemCode": "ABB-1x" });
  });

  it("leaves no empty undo step behind the lookup flag", async () => {
    renderGrid();
    const input = codeInput("VT-1");

    type(input, "abb-2");
    fireEvent.blur(input);
    await waitFor(() => expect(drafts()["bom:1:itemId"]).toBe("502"));

    // One Undo takes the relink back to the typed text, the next one to the saved line.
    act(() => control.undo());
    expect(drafts()).toEqual({ "bom:1:itemCode": "abb-2" });
    act(() => control.undo());
    expect(drafts()).toEqual({});
  });

  it("drops the identity drafts when the saved item is chosen again", async () => {
    renderGrid({
      "bom:1:itemId": "501",
      "bom:1:itemCode": "ABB-1",
      "bom:1:itemName": "Name ABB-1",
      "bom:1:itemBrand": "ABB",
      "bom:1:itemUnit": "Bộ",
      "bom:1:itemCost": "2500",
    });
    const input = codeInput("VT-1");

    // Typing over a chosen item takes the choice back; the saved code then drops everything.
    type(input, "VT-1");
    expect(drafts()).toEqual({ "bom:1:itemCode": "VT-1" });
    fireEvent.blur(input);

    await waitFor(() => expect(drafts()).toEqual({}));
  });

  it("chooses the item a line already has without leaving a draft", async () => {
    fetchPage.mockImplementation(() =>
      Promise.resolve({ data: [catalogItem(101, "VT-1")] }),
    );
    resolveCode.mockResolvedValue(catalogItem(101, "VT-1"));
    fetchItem.mockResolvedValue(catalogItem(101, "VT-1"));
    renderGrid();
    const input = codeInput("VT-1");

    type(input, "VT-1x");
    type(input, "VT-1");
    fireEvent.blur(input);

    await waitFor(() => expect(drafts()).toEqual({}));
  });
});

describe("the name, brand and unit of a free line", () => {
  it("are typed into the draft, and an empty name or unit marks the cell", () => {
    renderGrid();

    const name = screen.getByLabelText("Tên Cable") as HTMLInputElement;
    type(name, "Cable 3x2.5");
    type(screen.getByLabelText("Hãng Cable"), "New brand");
    type(screen.getByLabelText("ĐVT Cable"), "cuộn");

    expect(drafts()).toEqual({
      "bom:3:itemName": "Cable 3x2.5",
      "bom:3:itemBrand": "New brand",
      "bom:3:itemUnit": "cuộn",
    });
    type(name, "  ");
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(toBulkPayload(drafts(), revision).invalidKeys).toContain(
      "bom:3:itemName",
    );
  });

  it("stop being typed when a catalog code turns the free line into an item line", async () => {
    renderGrid();

    type(codeInput("Cable"), "ABB-1");
    fireEvent.blur(codeInput("Cable"));

    await waitFor(() => expect(drafts()["bom:3:itemId"]).toBe("501"));
    expect(screen.queryByLabelText("Tên Cable")).toBeNull();
    expect(screen.getByTestId("bom-name-3").textContent).toContain(
      "Name ABB-1",
    );
  });

  it("are read only on a line with an item, and nothing is typed into a deleted line", () => {
    renderGrid({ "del:3": "1" });

    expect(screen.queryByLabelText("Tên Item 1")).toBeNull();
    expect(screen.queryByLabelText("Hãng Item 1")).toBeNull();
    expect(screen.queryByLabelText("ĐVT Item 1")).toBeNull();
    // The code cell of that line is a field, so the labels above are looked up, not absent.
    expect(codeInput("VT-1")).toBeTruthy();
    // The deleted free line has no fields either; its code cell shows the text.
    expect(screen.queryByLabelText("Tên Cable")).toBeNull();
    expect(screen.queryByLabelText("Mã Cable")).toBeNull();
    expect(screen.getByTestId("bom-name-3").textContent).toContain("Cable");
  });
});
