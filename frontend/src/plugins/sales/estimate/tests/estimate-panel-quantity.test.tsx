import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NotificationProvider } from "@/kernel/core/contexts/NotificationContext";
import viCommon from "@/kernel/langs/vi/common.json";
import viEstimate from "@/kernel/langs/vi/estimate.json";
import viModal from "@/kernel/langs/vi/modal.json";
import viStatus from "@/kernel/langs/vi/status.json";

import { ItemPermission } from "@plugins/catalog/item/permissions/item-permission.keys";
import { EstimateDetailPage } from "@plugins/sales/estimate/components/EstimateDetailPage";
import { EstimatePermission } from "@plugins/sales/estimate/permissions/estimate-permission.keys";

const apiGet = vi.hoisted(() => vi.fn());
const apiPost = vi.hoisted(() => vi.fn());
const apiPatch = vi.hoisted(() => vi.fn());
const apiDelete = vi.hoisted(() => vi.fn());
const granted = vi.hoisted(() => ({ value: new Set<string>() }));
const can = vi.hoisted(() =>
  vi.fn((permission: string) => granted.value.has(permission)),
);

vi.mock("@/kernel/core/api/api", () => ({
  default: {
    get: apiGet,
    post: apiPost,
    patch: apiPatch,
    delete: apiDelete,
  },
}));

vi.mock("@/kernel/core/auth/AuthContext", () => ({
  useAuth: () => ({
    can,
    permissions: [...granted.value],
    user: { id: 50, role: "director" },
    logout: vi.fn(),
  }),
  useOptionalAuth: () => ({ can, permissions: [...granted.value] }),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "7" }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/kernel/i18n/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/sales/estimates/7",
  Link: ({ children }: { children: React.ReactNode }) => children,
}));

/** One panel of 2 cabinets with one line: 2 × 5.000.000 = 10.000.000 VND. */
function revision(quantity = 2) {
  return {
    id: 71,
    estimateId: 7,
    revision: 1,
    status: "draft",
    updatedAt: "2027-01-05T02:00:00.000Z",
    total: 5000000 * quantity,
    submittedAt: null,
    panels: [
      {
        id: 1,
        tag: "MSB-01",
        description: "Main board",
        quantity,
        unitCost: 5000000,
        total: 5000000 * quantity,
        bomLines: [
          {
            id: 11,
            itemId: 111,
            itemCode: "CB-3X4",
            itemName: "Cable 3x4",
            itemBrand: "Schneider",
            itemUnit: "Cái",
            quantity: 10,
            unitCost: 500000,
            amount: 5000000,
            note: null,
          },
        ],
        costLines: [],
      },
    ],
  };
}

function detail() {
  return {
    id: 7,
    code: "DT_2027_0001",
    requestId: 5,
    status: "draft",
    latestRevision: 1,
    total: 10000000,
    request: {
      id: 5,
      code: "YC_2027_0001",
      title: "Panel line control cabinet",
      status: "estimating",
      customerName: "Alpha Panels",
      salesOwnerId: 11,
      salesOwnerName: "Sales A",
      assignedEngineerId: 30,
      assignedEngineerName: "Engineer A",
    },
    revisions: [{ revision: 1, status: "draft", total: 10000000 }],
    current: revision(),
  };
}

function renderPage() {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <NextIntlClientProvider
        locale="vi"
        messages={{
          common: viCommon,
          estimate: viEstimate,
          modal: viModal,
          status: viStatus,
        }}
      >
        <NotificationProvider>
          <EstimateDetailPage />
        </NotificationProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const amountOf = (testId: string) =>
  (screen.getByTestId(testId).textContent ?? "").replace(/[^\d.]/g, "");

const quantityInput = () => screen.getByLabelText("Số lượng tủ MSB-01");
const saveButton = () => screen.getByRole("button", { name: "Lưu" });

beforeEach(() => {
  vi.clearAllMocks();
  granted.value = new Set([
    EstimatePermission.read,
    EstimatePermission.update,
    EstimatePermission.submit,
    EstimatePermission.create,
    ItemPermission.referencePriceRead,
  ]);
  apiGet.mockImplementation((url: string) =>
    Promise.resolve({ data: url === "/sales/estimates/7" ? detail() : null }),
  );
});

afterEach(cleanup);

describe("panel quantity in the draft", () => {
  it("follows the typed quantity without saving, also after leaving the field", async () => {
    renderPage();
    await screen.findByTestId("revision-total");

    fireEvent.change(quantityInput(), { target: { value: "3" } });
    fireEvent.blur(quantityInput());

    expect(amountOf("panel-total")).toBe("15.000.000");
    expect(apiPatch).not.toHaveBeenCalled();
    expect((quantityInput() as HTMLInputElement).value).toBe("3");
  });

  it("keeps a wrong quantity in the draft after blur, marks it and blocks Save", async () => {
    renderPage();
    await screen.findByTestId("revision-total");

    for (const wrong of ["0", ""]) {
      fireEvent.change(quantityInput(), { target: { value: wrong } });
      fireEvent.blur(quantityInput());

      expect((quantityInput() as HTMLInputElement).value).toBe(wrong);
      expect(quantityInput()).toHaveAttribute("aria-invalid", "true");

      fireEvent.click(saveButton());
      await screen.findByText(viEstimate.save.invalid);
      expect(apiPatch).not.toHaveBeenCalled();
    }
  });

  it("sends the quantity with Save in the bulk body", async () => {
    apiPatch.mockResolvedValue({ data: revision(3) });
    renderPage();
    await screen.findByTestId("revision-total");

    fireEvent.change(quantityInput(), { target: { value: "3" } });
    fireEvent.blur(quantityInput());
    fireEvent.click(saveButton());

    await waitFor(() => expect(apiPatch).toHaveBeenCalledTimes(1));
    expect(apiPatch).toHaveBeenCalledWith("/sales/estimates/7/bom-lines/bulk", {
      baseUpdatedAt: "2027-01-05T02:00:00.000Z",
      update: [],
      create: [],
      delete: [],
      panels: [{ id: 1, quantity: 3 }],
    });
  });

  it("drops the draft of a panel when the panel dialog saves it", async () => {
    apiPatch.mockResolvedValue({ data: revision(2) });
    renderPage();
    await screen.findByTestId("revision-total");

    fireEvent.change(quantityInput(), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Sửa tủ" }));
    // The panel dialog renders last, so its Save is the last "Lưu" on the page.
    await screen.findByDisplayValue("MSB-01");
    const saves = screen.getAllByRole("button", { name: "Lưu" });
    fireEvent.click(saves[saves.length - 1]);

    await waitFor(() => expect(apiPatch).toHaveBeenCalledTimes(1));
    // The dialog's own save goes to the panel route, not to the bulk route.
    expect(apiPatch.mock.calls[0][0]).toBe("/sales/estimates/7/panels/1");
    await waitFor(() =>
      expect((quantityInput() as HTMLInputElement).value).toBe("2"),
    );
    expect(screen.getByText(viEstimate.save.clean)).toBeInTheDocument();

    // The saved value is final: Undo must not bring the old draft back.
    fireEvent.click(screen.getByRole("button", { name: "Hoàn tác" }));
    expect((quantityInput() as HTMLInputElement).value).toBe("2");
    expect(screen.getByText(viEstimate.save.clean)).toBeInTheDocument();
  });

  it("drops the drafts of a panel that is deleted", async () => {
    apiDelete.mockResolvedValue({
      data: { ...revision(2), panels: [] },
    });
    renderPage();
    await screen.findByTestId("revision-total");

    fireEvent.change(quantityInput(), { target: { value: "3" } });
    // A draft of one of the panel's lines goes with it.
    fireEvent.change(screen.getByLabelText("Số lượng CB-3X4"), {
      target: { value: "4" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Xoá tủ" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Xoá" }));

    await waitFor(() => expect(apiDelete).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.queryByLabelText("Số lượng tủ MSB-01")).toBeNull(),
    );
    expect(screen.queryByText(viEstimate.save.unsaved)).toBeNull();
  });
});
