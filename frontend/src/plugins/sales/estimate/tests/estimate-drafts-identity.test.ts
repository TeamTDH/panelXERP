import { describe, expect, it } from "vitest";

import {
  identityDrafts,
  lineWithDrafts,
  panelDraftKeys,
  panelFigures,
} from "@plugins/sales/estimate/utils/estimate-drafts";

import type {
  EstimateBomLine,
  EstimatePanel,
} from "@plugins/sales/estimate/types";

const line = (overrides: Partial<EstimateBomLine> = {}): EstimateBomLine => ({
  id: 11,
  itemId: 111,
  itemCode: "CB-3X4",
  itemName: "Cable 3x4",
  itemBrand: "Schneider",
  itemUnit: "Cái",
  quantity: 2,
  unitCost: 1000,
  amount: 2000,
  note: null,
  ...overrides,
});

const panelOf = (lines: EstimateBomLine[]) =>
  ({
    id: 1,
    tag: "P",
    quantity: 1,
    bomLines: lines,
    costLines: [],
  }) as unknown as EstimatePanel;

describe("lineWithDrafts", () => {
  it("lays the drafted identity and cost over the saved line", () => {
    const result = lineWithDrafts(line(), {
      "bom:11:itemId": "501",
      "bom:11:itemCode": "ABB-1",
      "bom:11:itemName": "Breaker",
      "bom:11:itemBrand": "",
      "bom:11:itemUnit": "Bộ",
      "bom:11:itemCost": "2500",
    });

    expect(result).toMatchObject({
      itemId: 501,
      itemCode: "ABB-1",
      itemName: "Breaker",
      itemBrand: null,
      itemUnit: "Bộ",
      unitCost: 2500,
      quantity: 2,
    });
  });

  it("returns the line as it is when nothing is drafted", () => {
    const saved = line();
    expect(lineWithDrafts(saved, { "bom:99:itemCode": "X" })).toEqual(saved);
  });

  it("keeps the saved item when only a code is being typed", () => {
    expect(lineWithDrafts(line(), { "bom:11:itemCode": "AB" })).toMatchObject({
      itemId: 111,
      itemCode: "AB",
    });
  });
});

describe("panelFigures with a relinked line", () => {
  it("uses the reference price of the new item, before a drafted unit cost", () => {
    const panel = panelOf([line()]);

    const figures = panelFigures(panel, {
      "bom:11:itemCost": "2500",
      "bom:11:unitCost": "9",
    });

    expect(figures.bomLines).toEqual([{ quantity: 2, unitCost: "2500" }]);
    expect(panelFigures(panel, {}).bomLines[0].unitCost).toBe(1000);
  });
});

describe("identityDrafts", () => {
  const item = {
    id: 501,
    code: "ABB-1",
    name: "Breaker",
    brand: null,
    unit: "Bộ",
  };

  it("writes the six keys, the price being a number, null as zero or absent", () => {
    expect(identityDrafts(11, { ...item, referencePrice: 2500 })).toEqual({
      "bom:11:itemId": "501",
      "bom:11:itemCode": "ABB-1",
      "bom:11:itemName": "Breaker",
      "bom:11:itemBrand": "",
      "bom:11:itemUnit": "Bộ",
      "bom:11:itemCost": "2500",
    });
    expect(identityDrafts(11, { ...item, referencePrice: null })).toMatchObject(
      { "bom:11:itemCost": "0" },
    );
    // No permission to see prices: the cost is left to the server.
    expect(identityDrafts(11, item)).not.toHaveProperty("bom:11:itemCost");
  });
});

describe("panelDraftKeys", () => {
  it("lists the identity, cost and lookup keys of the lines of a deleted panel", () => {
    const keys = panelDraftKeys(panelOf([line()]), {}, true);

    expect(keys).toEqual(
      expect.arrayContaining([
        "panel:1:quantity",
        "del:11",
        "bom:11:quantity",
        "bom:11:itemId",
        "bom:11:itemCode",
        "bom:11:itemName",
        "bom:11:itemBrand",
        "bom:11:itemUnit",
        "bom:11:itemCost",
        "bom:11:lookup",
      ]),
    );
    expect(panelDraftKeys(panelOf([line()]), {}, false)).toEqual([
      "panel:1:quantity",
    ]);
  });
});
