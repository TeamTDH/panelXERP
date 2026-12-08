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

import { EstimateCodeCell } from "@plugins/sales/estimate/components/EstimateCodeCell";

import type { Item } from "@plugins/catalog/item/types";

const fetchPage = vi.hoisted(() => vi.fn());
vi.mock("@plugins/catalog/_shared/gateways/item-gateway", () => ({
  fetchItemPickerPage: fetchPage,
}));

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

/** A catalog that answers a search with the items whose code contains it. */
function catalog(items: Item[]) {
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
    expect(written({ "new:-1:panelId": "3" })).toEqual({
      "new:-2:panelId": "3",
      "new:-2:itemId": "1",
      "new:-2:itemCode": "MCCB-3P-100",
      "new:-2:itemName": "Aptomat 3P",
      "new:-2:itemBrand": "ABB",
      "new:-2:itemUnit": "bộ",
      "new:-2:quantity": "1",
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
    expect(fetchPage).toHaveBeenCalledTimes(200);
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
    const entries = written({
      "bom:5:quantity": "3",
      "new:-4:panelId": "9",
    });
    const ids = Object.keys(entries)
      .filter((key) => key.endsWith(":itemId"))
      .map((key) => key.split(":")[1]);
    expect(ids).toEqual(["-5", "-6"]);
  });

  it("keeps the column header key a plain string", () => {
    // The cell's own messages once shared `bom.code` and turned the grid header into a path.
    expect(typeof viEstimate.bom.code).toBe("string");
  });
});
