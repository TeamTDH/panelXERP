import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NotificationProvider } from "@/kernel/core/contexts/NotificationContext";
import viCommon from "@/kernel/langs/vi/common.json";
import viModal from "@/kernel/langs/vi/modal.json";
import viRequest from "@/kernel/langs/vi/request.json";
import viStatus from "@/kernel/langs/vi/status.json";

import { RequestDetailPage } from "@plugins/sales/request/components/RequestDetailPage";
import { RequestPermission } from "@plugins/sales/request/permissions/request-permission.keys";

const apiGet = vi.hoisted(() => vi.fn());
const apiPost = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());
const granted = vi.hoisted(() => ({ value: new Set<string>() }));
const can = vi.hoisted(() =>
  vi.fn((permission: string) => granted.value.has(permission)),
);

vi.mock("@/kernel/core/api/api", () => ({
  default: { get: apiGet, post: apiPost, patch: vi.fn(), delete: vi.fn() },
}));

vi.mock("@/kernel/core/auth/AuthContext", () => ({
  useAuth: () => ({
    can,
    permissions: [...granted.value],
    user: { id: 11, role: "sales" },
    logout: vi.fn(),
  }),
  useOptionalAuth: () => ({ can, permissions: [...granted.value] }),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "5" }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/kernel/i18n/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  usePathname: () => "/sales/requests/5",
  Link: ({ children }: { children: React.ReactNode }) => children,
}));

// The popup needs real layout to open; a stub button stands in for choosing a customer.
vi.mock("@/kernel/core/components/ui/RecordPickerSourceField", () => ({
  RecordPickerSourceField: ({
    onChange,
  }: {
    onChange: (customer: { id: number; code: string; name: string }) => void;
  }) => (
    <button
      type="button"
      onClick={() => onChange({ id: 7, code: "KH_0007", name: "Beta Steel" })}
    >
      pick-customer
    </button>
  ),
}));

const DETAIL = {
  id: 5,
  code: "YC_2027_0001",
  title: "Panel line control cabinet",
  status: "estimated",
  customerId: 3,
  salesOwnerId: 11,
  assignedEngineerId: null,
  customer: { id: 3, code: "KH_0001", name: "Alpha Panels" },
  project: null,
  contact: null,
};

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
          request: viRequest,
          modal: viModal,
          status: viStatus,
        }}
      >
        <NotificationProvider>
          <RequestDetailPage />
        </NotificationProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const openDialog = async () =>
  fireEvent.click(await screen.findByRole("button", { name: "Nhân bản" }));
const submit = () =>
  fireEvent.click(screen.getByRole("button", { name: "Tạo bản sao" }));

beforeEach(() => {
  vi.clearAllMocks();
  granted.value = new Set([RequestPermission.read, RequestPermission.create]);
  apiGet.mockImplementation((url: string) =>
    Promise.resolve({ data: url === "/sales/requests/5" ? DETAIL : [] }),
  );
  apiPost.mockResolvedValue({ data: { id: 44 } });
});

afterEach(cleanup);

describe("cloning a request", () => {
  it("sends the chosen customer and the prefilled title, then opens the copy", async () => {
    renderPage();
    await openDialog();

    expect(screen.getByDisplayValue(DETAIL.title)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "pick-customer" }));
    submit();

    await waitFor(() =>
      expect(apiPost).toHaveBeenCalledWith("/sales/requests/5/clone", {
        customerId: 7,
        title: DETAIL.title,
      }),
    );
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/sales/requests/44"),
    );
  });

  it("sends nothing and names the field while the customer or title is missing", async () => {
    renderPage();
    await openDialog();
    fireEvent.change(screen.getByDisplayValue(DETAIL.title), {
      target: { value: "   " },
    });
    submit();

    expect(screen.getByText("Vui lòng chọn khách hàng.")).toBeInTheDocument();
    expect(screen.getByText("Vui lòng nhập tiêu đề.")).toBeInTheDocument();
    expect(apiPost).not.toHaveBeenCalled();
  });

  it("offers no clone button without request:create", async () => {
    granted.value = new Set([RequestPermission.read]);
    renderPage();

    await screen.findAllByText(DETAIL.title);

    expect(screen.queryByRole("button", { name: "Nhân bản" })).toBeNull();
  });
});
