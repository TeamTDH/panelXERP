import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import viCommon from "@/kernel/langs/vi/common.json";
import viEstimate from "@/kernel/langs/vi/estimate.json";

import { ItemPermission } from "@plugins/catalog/item/permissions/item-permission.keys";
import { NotInCatalogList } from "@plugins/sales/estimate/components/NotInCatalogList";

const apiGet = vi.hoisted(() => vi.fn());
const granted = vi.hoisted(() => ({ value: new Set<string>() }));
const can = vi.hoisted(() =>
  vi.fn((permission: string) => granted.value.has(permission)),
);

vi.mock("@/kernel/core/api/api", () => ({
  default: { get: apiGet, post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

vi.mock("@/kernel/core/auth/AuthContext", () => ({
  useAuth: () => ({ can, permissions: [...granted.value], user: { id: 50 } }),
  useOptionalAuth: () => ({ can, permissions: [...granted.value] }),
}));

vi.mock("@/kernel/i18n/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/sales/estimates/not-in-catalog",
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

const LINE = {
  id: 5,
  itemName: "Cap cable",
  itemBrand: null,
  itemUnit: "m",
  quantity: 3,
  estimateId: 9,
  estimateCode: "DT_2027_0001",
  requestCode: "YC_2027_0001",
};

function renderList() {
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
        <NotInCatalogList />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  granted.value = new Set([ItemPermission.create]);
  apiGet.mockResolvedValue({ data: [LINE] });
});

afterEach(cleanup);

describe("NotInCatalogList", () => {
  it("lists each free line with its estimate and request, linking to the estimate", async () => {
    renderList();

    expect(await screen.findByText("Cap cable")).toBeInTheDocument();
    expect(apiGet).toHaveBeenCalledWith("/sales/estimates/not-in-catalog");
    expect(screen.getByText("YC_2027_0001")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "DT_2027_0001" });
    expect(link).toHaveAttribute("href", "/sales/estimates/9");
    // A line with no brand shows the empty value, not a blank cell.
    expect(screen.getAllByText(viEstimate.emptyValue).length).toBeGreaterThan(
      0,
    );
  });

  it("shows the empty state when nothing is waiting", async () => {
    apiGet.mockResolvedValue({ data: [] });
    renderList();

    expect(
      await screen.findByText(viEstimate.notInCatalogList.empty),
    ).toBeInTheDocument();
  });

  it("sends no request and says so for a user without item:create", () => {
    granted.value = new Set();
    renderList();

    expect(apiGet).not.toHaveBeenCalled();
    expect(
      screen.getByText(viEstimate.notInCatalogList.forbidden),
    ).toBeInTheDocument();
  });

  it("shows an error, not a blank page, when the read fails", async () => {
    apiGet.mockRejectedValue(new Error("boom"));
    renderList();

    await waitFor(() =>
      expect(
        screen.getByText(viEstimate.notInCatalogList.error),
      ).toBeInTheDocument(),
    );
  });
});
