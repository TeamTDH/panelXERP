import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";

import viCommon from "@/kernel/langs/vi/common.json";
import viQuotation from "@/kernel/langs/vi/quotation.json";
import viStatus from "@/kernel/langs/vi/status.json";

import { formatRevisionCode } from "@plugins/sales/_shared/utils/revision-code";
import { QuotationTable } from "@plugins/sales/quotation/components/QuotationTable";

import type { QuotationListItem } from "@plugins/sales/quotation/types";

afterEach(cleanup);

const row = (latestVer: number) =>
  ({
    id: latestVer,
    code: "03-08092026/BG",
    latestVer,
    request: { id: 5, code: "YC_2026_0001", title: "Cabinet" },
  }) as QuotationListItem;

const renderTable = (latestVer: number) =>
  render(
    <NextIntlClientProvider
      locale="vi"
      messages={{ common: viCommon, quotation: viQuotation, status: viStatus }}
    >
      <QuotationTable data={[row(latestVer)]} onOpen={() => {}} />
    </NextIntlClientProvider>,
  );

describe("revision code", () => {
  it("leaves version 1 unsuffixed and counts revisions from one", () => {
    expect(formatRevisionCode("03-08092026/BG", 1)).toBe("03-08092026/BG");
    expect(formatRevisionCode("03-08092026/BG", 3)).toBe("03-08092026/BG-R2");
  });

  it("shows the suffix in the list from the second version on", () => {
    renderTable(2);
    expect(screen.getAllByText("03-08092026/BG-R1").length).toBeGreaterThan(0);
    cleanup();

    renderTable(1);
    expect(screen.getAllByText("03-08092026/BG").length).toBeGreaterThan(0);
    expect(screen.queryByText(/BG-R/)).toBeNull();
  });
});
