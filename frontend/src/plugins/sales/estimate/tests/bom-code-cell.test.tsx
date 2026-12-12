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

import viEstimate from "@/kernel/langs/vi/estimate.json";

import { gridRows } from "@plugins/sales/estimate/components/EstimateBomGrid";
import { EstimateCodeCell } from "@plugins/sales/estimate/components/EstimateCodeCell";
import { useDraftHistory } from "@plugins/sales/estimate/hooks/useDraftHistory";
import {
  newLineIds,
  panelFigures,
} from "@plugins/sales/estimate/utils/estimate-drafts";
import { computePanelTotals } from "@plugins/sales/estimate/utils/estimate-totals";

import type { Item } from "@plugins/catalog/item/types";
import type { EstimatePanel } from "@plugins/sales/estimate/types";

const fetchPage = vi.hoisted(() => vi.fn());
const resolveCode = vi.hoisted(() => vi.fn());
const fetchItem = vi.hoisted(() => vi.fn());
vi.mock("@plugins/catalog/_shared/gateways/item-gateway", () => ({
  fetchItemPickerPage: fetchPage,
  resolveItemPickerCode: resolveCode,
  fetchItemPickerItem: fetchItem,
}));

/** What the server answers a lookup with when nothing matches. */
const notFound = { isAxiosError: true, response: { status: 404 } };

const item = (id: number, code: string, extra: Partial<Item> = {}): Item =>
  ({
    id,
    code,
    name: `Name ${code}`,
    brand: "ABB",
    unit: "cái",
    group: "other",
    ...extra,
  }) as Item;

/** A catalog: a search answers with codes containing the text, a lookup with the exact one. */
function catalog(items: Item[]) {
  resolveCode.mockImplementation((code: string) => {
    const hit = items.find(
      (entry) => entry.code.toUpperCase() === code.toUpperCase(),
    );
    return hit ? Promise.resolve(hit) : Promise.reject(notFound);
  });
  fetchItem.mockImplementation((id: number) =>
    Promise.resolve(items.find((entry) => entry.id === id)),
  );
  fetchPage.mockImplementation(({ search }: { search?: string }) =>
    Promise.resolve({
      data: items.filter((entry) =>
        entry.code.toUpperCase().includes((search ?? "").toUpperCase()),
      ),
    }),
  );
}

const onAdd = vi.fn();

/** What the last `onAdd` writes into a draft holding `present` (the cell hands over a builder). */
function written(present: Record<string, string> = {}, call = 0) {
  const build = onAdd.mock.calls[call][0] as (
    present: Record<string, string>,
  ) => Record<string, string>;
  return build(present);
}

function renderCell() {
  render(
    <NextIntlClientProvider locale="vi" messages={{ estimate: viEstimate }}>
      <EstimateCodeCell panelId={3} onAdd={onAdd} />
    </NextIntlClientProvider>,
  );
  return screen.getByLabelText("Mã vật tư") as HTMLInputElement;
}

const paste = (input: HTMLElement, text: string) =>
  act(async () => {
    fireEvent.paste(input, { clipboardData: { getData: () => text } });
  });

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(cleanup);

describe("the code cell", () => {
  it("suggests items while typing", async () => {
    catalog([item(1, "MCCB-3P-100"), item(2, "MCCB-1P-16"), item(3, "CB-3X4")]);
    const input = renderCell();

    fireEvent.change(input, { target: { value: "MCCB" } });

    const options = await screen.findAllByRole("option");
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveTextContent("MCCB-3P-100");
    expect(fetchPage).toHaveBeenCalledWith(
      expect.objectContaining({ search: "MCCB" }),
    );
  });

  it("fills name brand unit on choice", async () => {
    catalog([item(1, "MCCB-3P-100", { name: "Aptomat 3P", unit: "bộ" })]);
    const input = renderCell();

    fireEvent.change(input, { target: { value: "MCCB" } });
    fireEvent.mouseDown(await screen.findByRole("option"));

    // One undo step, and a temporary id below the existing -1.
    expect(onAdd).toHaveBeenCalledTimes(1);
    const entries = written({ "new:-1:panelId": "3" });
    const id = Number(Object.keys(entries)[0].split(":")[1]);
    expect(id).toBeLessThan(-1);
    expect(entries).toEqual({
      [`new:${id}:panelId`]: "3",
      [`new:${id}:itemId`]: "1",
      [`new:${id}:itemCode`]: "MCCB-3P-100",
      [`new:${id}:itemName`]: "Aptomat 3P",
      [`new:${id}:itemBrand`]: "ABB",
      [`new:${id}:itemUnit`]: "bộ",
      [`new:${id}:quantity`]: "1",
    });
    expect(input.value).toBe("");
  });

  it("unknown pasted code marks cell without row", async () => {
    catalog([item(1, "AAA"), item(2, "BBB")]);
    const input = renderCell();

    await paste(input, "AAA\nZZZ\nbbb\n");

    await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(1));
    const entries = written();
    // Two known codes (the match ignores case) make two lines; the unknown one makes none.
    expect(
      Object.keys(entries).filter((key) => key.endsWith(":itemId")),
    ).toHaveLength(2);
    expect(Object.values(entries)).not.toContain("ZZZ");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("status")).toHaveTextContent("ZZZ");
  });

  it("caps a paste at 200 codes", async () => {
    const all = Array.from({ length: 205 }, (_, index) =>
      item(index + 1, `C${String(index + 1).padStart(3, "0")}`),
    );
    catalog(all);
    const input = renderCell();

    await paste(input, all.map((entry) => entry.code).join("\n"));

    await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(1));
    expect(resolveCode).toHaveBeenCalledTimes(200);
    const entries = written();
    expect(
      Object.keys(entries).filter((key) => key.endsWith(":itemId")),
    ).toHaveLength(200);
    expect(screen.getByRole("status")).toHaveTextContent("5 mã");
  });

  it("allocates temporary ids against the draft at write time", async () => {
    catalog([item(1, "AAA"), item(2, "BBB")]);
    const input = renderCell();

    await paste(input, "AAA\nBBB");
    await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(1));

    // Other drafts (a saved line's quantity, a line added meanwhile) never yield a NaN id,
    // and the two new lines get distinct ids below the existing one.
    // Below any id a draft could already hold, including one stored by an earlier visit.
    const existing = -Date.now() * 2;
    const entries = written({
      "bom:5:quantity": "3",
      [`new:${existing}:panelId`]: "9",
    });
    const ids = Object.keys(entries)
      .filter((key) => key.endsWith(":itemId"))
      .map((key) => Number(key.split(":")[1]));
    expect(new Set(ids).size).toBe(2);
    for (const id of ids) expect(id).toBeLessThan(existing);
  });

  it("keeps the column header key a plain string", () => {
    // The cell's own messages once shared `bom.code` and turned the grid header into a path.
    expect(typeof viEstimate.bom.code).toBe("string");
  });
});

describe("the exact lookup of pasted codes", () => {
  it("finds a code the search does not return among its hits", async () => {
    catalog([item(1, "AAA"), item(2, "BBB")]);
    // A dense catalog: the exact code is ranked beyond what one search returns.
    fetchPage.mockResolvedValue({ data: [] });
    const input = renderCell();

    await paste(input, "AAA\nBBB");

    await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(1));
    expect(Object.values(written())).toEqual(
      expect.arrayContaining(["AAA", "BBB"]),
    );
  });

  it("reads a value that is only a barcode of an item as unknown", async () => {
    catalog([item(1, "AAA")]);
    resolveCode.mockImplementation((code: string) =>
      code === "AAA"
        ? Promise.resolve(item(1, "AAA"))
        : Promise.resolve(item(2, "OTHER")),
    );
    const input = renderCell();

    await paste(input, "AAA\n8930001");

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("8930001"),
    );
    expect(Object.values(written())).not.toContain("OTHER");
  });

  it("names the codes whose lookup failed and adds the others", async () => {
    catalog([item(1, "AAA"), item(2, "BBB")]);
    const answer = resolveCode.getMockImplementation() as (
      code: string,
    ) => unknown;
    resolveCode.mockImplementation((code: string) =>
      code === "BBB"
        ? Promise.reject({ isAxiosError: true, response: { status: 429 } })
        : answer(code),
    );
    const input = renderCell();

    await paste(input, "AAA\nBBB");

    await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(1));
    expect(Object.values(written())).toContain("AAA");
    expect(screen.getByRole("status")).toHaveTextContent("BBB");
    expect(screen.getByRole("status")).not.toHaveTextContent("AAA");
  });
});

describe("the price of a new draft line", () => {
  const panel = {
    id: 3,
    quantity: 1,
    bomLines: [],
    costLines: [],
  } as unknown as EstimatePanel;

  async function add(extra: Partial<Item>) {
    catalog([item(1, "AAA", extra)]);
    const input = renderCell();
    fireEvent.change(input, { target: { value: "AAA" } });
    fireEvent.mouseDown(await screen.findByRole("option"));
    return written();
  }

  it("shows the reference price on the row and counts it in the totals", async () => {
    const entries = await add({ referencePrice: 2500 });

    expect(gridRows(panel, entries)[0].line.unitCost).toBe(2500);
    expect(computePanelTotals(panelFigures(panel, entries)).unitCost).toBe(
      2500,
    );
  });

  it("is zero for an item with no price, as the server will store it", async () => {
    const entries = await add({ referencePrice: null });

    expect(Object.values(panelFigures(panel, entries).bomLines[0])).toContain(
      "0",
    );
  });

  it("writes no price for a reader the server sends none to", async () => {
    const entries = await add({});

    expect(
      Object.keys(entries).filter((key) => key.endsWith(":unitCost")),
    ).toEqual([]);
  });
});

describe("new lines around a save", () => {
  /** The cell writing into a real draft history, as it does inside the grid. */
  function renderWithHistory() {
    const history = {} as { current: ReturnType<typeof useDraftHistory> };
    function Harness() {
      history.current = useDraftHistory();
      return <EstimateCodeCell panelId={3} onAdd={history.current.setMany} />;
    }
    render(
      <NextIntlClientProvider locale="vi" messages={{ estimate: viEstimate }}>
        <Harness />
      </NextIntlClientProvider>,
    );
    const input = screen.getByLabelText("Mã vật tư") as HTMLInputElement;
    const add = async (code: string) => {
      fireEvent.change(input, { target: { value: code } });
      fireEvent.mouseDown(await screen.findByRole("option"));
    };
    const codes = () =>
      newLineIds(history.current.drafts, 3).map(
        (id) => history.current.drafts[`new:${id}:itemCode`],
      );
    return { history, add, codes };
  }

  it("keeps a line added after the sent one was undone", async () => {
    catalog([item(1, "AAA"), item(2, "BBB")]);
    const { history, add, codes } = renderWithHistory();
    await add("AAA");
    const sent = history.current.drafts;
    act(() => history.current.undo());
    await add("BBB");

    act(() => history.current.reset(sent));

    expect(codes()).toEqual(["BBB"]);
  });

  it("restoring a stored draft keeps its new line and the one added before restoring", async () => {
    catalog([item(2, "BBB")]);
    const { history, add, codes } = renderWithHistory();
    // Stored by an earlier visit, not applied yet.
    const stored = {
      "new:-1:panelId": "3",
      "new:-1:itemId": "1",
      "new:-1:itemCode": "AAA",
      "new:-1:quantity": "5",
    };
    await add("BBB");

    // What `restore` of the editor does: what was typed meanwhile wins over the stored entry.
    act(() =>
      history.current.hydrate({ ...stored, ...history.current.drafts }),
    );

    expect(codes().sort()).toEqual(["AAA", "BBB"]);
  });
});
