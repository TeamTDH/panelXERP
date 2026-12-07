import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";

import viCommon from "@/kernel/langs/vi/common.json";
import viOrder from "@/kernel/langs/vi/order.json";

import { OrderLines } from "@plugins/sales/order/components/OrderLines";

import type { OrderDetail } from "@plugins/sales/order/types";

afterEach(cleanup);

/** Only what `OrderLines` reads: the panels with their materials, totals and terms. */
function order(bomLines: OrderDetail["lines"][number]["bomLines"]) {
  return {
    lines: [
      {
        id: 1,
        tag: "MSB-01",
        description: null,
        quantity: 1,
        unitPrice: 1000,
        amount: 1000,
        bomLines,
      },
    ],
    subtotal: 1000,
    discountAmount: 0,
    taxable: 1000,
    vatRate: 8,
    vatAmount: 80,
    total: 1080,
    terms: [],
  } as unknown as OrderDetail;
}

const renderLines = (bomLines: OrderDetail["lines"][number]["bomLines"]) =>
  render(
    <NextIntlClientProvider
      locale="vi"
      messages={{ common: viCommon, order: viOrder }}
    >
      <OrderLines order={order(bomLines)} />
    </NextIntlClientProvider>,
  );

describe("OrderLines material line", () => {
  it("reads name · code · brand for a catalog material", () => {
    renderLines([
      {
        id: 11,
        itemCode: "VT-1",
        itemName: "Cap cable",
        itemBrand: "LS",
        itemUnit: "m",
        quantity: 2,
      },
    ]);

    expect(screen.getByTestId("order-bom-11")).toHaveTextContent(
      "Cap cable · VT-1 · LS",
    );
  });

  it("drops the empty code of a free-hand material instead of leaving a dangling dot", () => {
    renderLines([
      {
        id: 12,
        itemCode: "",
        itemName: "Cap cable",
        itemBrand: null,
        itemUnit: "m",
        quantity: 2,
      },
    ]);

    const text = screen.getByTestId("order-bom-12").textContent ?? "";
    expect(text).toContain("Cap cable");
    expect(text).not.toContain("·");
  });
});
