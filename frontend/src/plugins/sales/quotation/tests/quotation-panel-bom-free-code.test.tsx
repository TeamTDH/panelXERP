import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import viCommon from "@/kernel/langs/vi/common.json";
import viEstimate from "@/kernel/langs/vi/estimate.json";
import viQuotation from "@/kernel/langs/vi/quotation.json";

import { QuotationPanelBom } from "@plugins/sales/quotation/components/QuotationPanelBom";

import type { QuotationLine } from "@plugins/sales/quotation/types";

vi.mock("@/kernel/core/auth/AuthContext", () => ({
  useAuth: () => ({ can: () => false, permissions: [] }),
}));

afterEach(cleanup);

const line = (itemCode: string): QuotationLine => ({
  id: 7,
  tag: "MSB-01",
  description: null,
  quantity: 1,
  unitCost: 1000,
  marginPercent: 0,
  unitPrice: 1000,
  amount: 1000,
  bomLines: [
    {
      id: 21,
      itemCode,
      itemName: "Cap cable",
      itemBrand: null,
      itemUnit: "m",
      quantity: 2,
    },
  ],
  costLines: [],
});

const renderBom = (itemCode: string) =>
  render(
    <NextIntlClientProvider
      locale="vi"
      messages={{
        common: viCommon,
        estimate: viEstimate,
        quotation: viQuotation,
      }}
    >
      <QuotationPanelBom line={line(itemCode)} />
    </NextIntlClientProvider>,
  );

describe("QuotationPanelBom code column", () => {
  it("shows the code of a catalog material", () => {
    renderBom("VT-1");

    expect(screen.getByTestId("panel-bom-7")).toHaveTextContent("VT-1");
  });

  it("shows a dash, not a blank cell, for the empty code of a free-hand material", () => {
    renderBom("");

    const cells = screen
      .getByText("Cap cable")
      .closest("tr")
      ?.querySelectorAll("td");
    // position, description, code, brand, unit, quantity
    expect(cells?.[2]).toHaveTextContent(viEstimate.emptyValue);
  });
});
