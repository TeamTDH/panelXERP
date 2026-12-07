import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import viCommon from "@/kernel/langs/vi/common.json";
import viEstimate from "@/kernel/langs/vi/estimate.json";

import { EstimateLayoutPreview } from "@plugins/sales/estimate/components/EstimateLayoutPreview";

import type { EstimatePanel } from "@plugins/sales/estimate/types";

const apiGet = vi.hoisted(() => vi.fn());

vi.mock("@/kernel/core/api/api", () => ({
  default: { get: apiGet, post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const PREVIEW_URL = "/sales/quotations/from-estimate/9/preview.pdf";

function panel(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    tag: "MSB-01",
    description: "Main board",
    quantity: 2,
    bomLines: [
      {
        id: 10,
        itemId: 5,
        itemCode: "MCCB-100",
        itemName: "Aptomat 100A",
        itemBrand: "LS",
        itemUnit: "cái",
        quantity: 2,
        unitCost: 1000,
        ...overrides,
      },
    ],
    costLines: [],
  } as unknown as EstimatePanel;
}

const calls = () => apiGet.mock.calls.filter(([url]) => url === PREVIEW_URL);

function tree(panels: EstimatePanel[], client: QueryClient) {
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider
        locale="vi"
        messages={{ common: viCommon, estimate: viEstimate }}
      >
        <EstimateLayoutPreview estimateId={9} panels={panels} />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

function renderPreview(panels: EstimatePanel[]) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = render(tree(panels, client));
  return {
    ...view,
    setPanels: (next: EstimatePanel[]) => view.rerender(tree(next, client)),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  let count = 0;
  Object.assign(URL, {
    createObjectURL: vi.fn(() => `blob:layout-${++count}`),
    revokeObjectURL: vi.fn(),
  });
  apiGet.mockResolvedValue({ data: new Blob(["pdf"]) });
});

afterEach(cleanup);

describe("EstimateLayoutPreview", () => {
  it("shows the price-free layout PDF fetched once with the app's api", async () => {
    renderPreview([panel()]);

    expect(
      await screen.findByTitle(viEstimate.layoutPreview.frameTitle),
    ).toHaveAttribute("src", "blob:layout-1");
    expect(calls()).toHaveLength(1);
    expect(calls()[0][1]).toMatchObject({ responseType: "blob" });
  });

  it("fetches again when a material changes", async () => {
    const { setPanels } = renderPreview([panel()]);
    await screen.findByTitle(viEstimate.layoutPreview.frameTitle);

    setPanels([panel({ quantity: 5 })]);

    await waitFor(() => expect(calls()).toHaveLength(2));
  });

  it("does not fetch again when only a cost changes, since no price is printed", async () => {
    const { setPanels } = renderPreview([panel()]);
    await screen.findByTitle(viEstimate.layoutPreview.frameTitle);

    setPanels([panel({ unitCost: 99999 })]);

    expect(calls()).toHaveLength(1);
  });

  it("shows an error, not a blank frame, when the preview fails", async () => {
    apiGet.mockRejectedValue(new Error("boom"));
    renderPreview([panel()]);

    expect(
      await screen.findByText(viEstimate.layoutPreview.error),
    ).toBeInTheDocument();
    expect(screen.queryByTitle(viEstimate.layoutPreview.frameTitle)).toBeNull();
  });
});
