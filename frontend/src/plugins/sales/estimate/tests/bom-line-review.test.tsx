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
    user: { id: 30, role: "engineer" },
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

interface LineOptions {
  ai?: boolean;
  verified?: boolean;
  reviewedBy?: string;
}

function line(id: number, code: string, options: LineOptions = {}) {
  return {
    id,
    itemId: id + 100,
    itemCode: code,
    itemName: `Name ${code}`,
    itemBrand: "Schneider",
    itemUnit: "Cái",
    quantity: 2,
    unitCost: 1000,
    amount: 2000,
    note: null,
    isAiGenerated: options.ai ?? false,
    aiConfidence: options.ai ? 0.85 : null,
    aiNote: options.ai ? `Matched ${code} by rating` : null,
    isVerified: options.verified ?? false,
    reviewedBy: options.reviewedBy ? 40 : null,
    reviewedByName: options.reviewedBy ?? null,
    reviewedAt: options.reviewedBy ? "2026-12-12T03:00:00.000Z" : null,
  };
}

/** One panel: two unverified AI lines, one verified AI line and one manual line. */
function revision(lines: Array<ReturnType<typeof line>>) {
  return {
    id: 71,
    estimateId: 7,
    revision: 1,
    status: "draft",
    updatedAt: "2026-12-12T02:00:00.000Z",
    total: 8000,
    submittedAt: null,
    unverifiedAiCount: lines.filter((l) => l.isAiGenerated && !l.isVerified)
      .length,
    panels: [
      {
        id: 1,
        tag: "MSB-01",
        description: null,
        quantity: 1,
        unitCost: 8000,
        total: 8000,
        isAiGenerated: lines.some((l) => l.isAiGenerated),
        aiNote: lines.some((l) => l.isAiGenerated)
          ? "Panel from template"
          : null,
        bomLines: lines,
        costLines: [],
      },
    ],
  };
}

const AI_LINES = [
  line(11, "AI-A", { ai: true }),
  line(12, "AI-B", { ai: true }),
  line(13, "AI-C", { ai: true, verified: true }),
  line(14, "MAN-D"),
];

function detail(current: ReturnType<typeof revision>) {
  return {
    id: 7,
    code: "DT_2027_0001",
    requestId: 5,
    status: "draft",
    latestRevision: 1,
    total: current.total,
    request: {
      id: 5,
      code: "YC_2027_0001",
      title: "Panel line control cabinet",
      status: "estimating",
      customerName: "Alpha Panels",
      salesOwnerId: 11,
      assignedEngineerId: 30,
      assignedEngineerName: "Engineer A",
    },
    revisions: [{ revision: 1, status: "draft", total: current.total }],
    current,
  };
}

function respond(current: object) {
  apiGet.mockImplementation((url: string) =>
    url === "/sales/estimates/7"
      ? Promise.resolve({
          data: detail(current as ReturnType<typeof revision>),
        })
      : Promise.resolve({ data: null }),
  );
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

const ENGINEER = [
  EstimatePermission.read,
  EstimatePermission.update,
  EstimatePermission.submit,
  EstimatePermission.create,
];

beforeEach(() => {
  vi.clearAllMocks();
  granted.value = new Set(ENGINEER);
  respond(revision(AI_LINES));
});

afterEach(cleanup);

const LINES = [line(11, "A"), line(12, "B", { reviewedBy: "Lead" })];
const box = (code: string) =>
  screen.findByRole("checkbox", { name: `Đã rà dòng ${code}` });
const gets = () =>
  apiGet.mock.calls.filter(([url]) => url === "/sales/estimates/7").length;

beforeEach(() => respond(revision(LINES)));

describe("BOM line review mark", () => {
  it("shows who reviewed a line and when", async () => {
    renderPage();

    const reviewed = await box("B");
    expect(reviewed).toBeChecked();
    const cell = reviewed.closest("td") as HTMLElement;
    expect(within(cell).getByText("Lead")).toBeInTheDocument();
    expect(within(cell).getByText("12/12/2026")).toBeInTheDocument();
    expect(await box("A")).not.toBeChecked();
    // First column, so it is visible without scrolling the grid sideways.
    const row = cell.closest("tr") as HTMLElement;
    expect(row.firstElementChild).toBe(cell);
  });

  it("sends the tick with the updatedAt on screen and shows the answer", async () => {
    apiPatch.mockResolvedValue({
      data: revision([line(11, "A", { reviewedBy: "Engineer A" }), LINES[1]]),
    });
    renderPage();

    fireEvent.click(await box("A"));

    await waitFor(() => expect(apiPatch).toHaveBeenCalledTimes(1));
    expect(apiPatch).toHaveBeenCalledWith(
      "/sales/estimates/7/bom-lines/11/review",
      { reviewed: true, baseUpdatedAt: "2026-12-12T02:00:00.000Z" },
    );
    await waitFor(async () => expect(await box("A")).toBeChecked());
  });

  it("can still be ticked on the submitted revision", async () => {
    respond({ ...revision(LINES), status: "submitted" });
    apiPatch.mockResolvedValue({ data: revision(LINES) });
    renderPage();

    const reviewed = await box("B");
    expect(reviewed).toBeEnabled();
    fireEvent.click(reviewed);

    await waitFor(() =>
      expect(apiPatch).toHaveBeenCalledWith(
        "/sales/estimates/7/bom-lines/12/review",
        expect.objectContaining({ reviewed: false }),
      ),
    );
  });

  it("is read-only for a reader who may not write the estimate", async () => {
    granted.value = new Set([EstimatePermission.read]);
    renderPage();

    expect(await box("A")).toBeDisabled();
    expect(await box("B")).toBeChecked();
  });

  it("locks while a typed value is unsaved", async () => {
    renderPage();
    const quantity = await screen.findByLabelText("Số lượng A");

    fireEvent.change(quantity, { target: { value: "9" } });

    expect(await box("A")).toBeDisabled();
  });

  it("reloads the estimate when the server says it changed", async () => {
    apiPatch.mockRejectedValue(
      Object.assign(new Error("conflict"), {
        isAxiosError: true,
        response: {
          status: 409,
          data: { message: "The estimate changed since you opened it" },
        },
      }),
    );
    renderPage();
    const first = await box("A");
    const before = gets();

    fireEvent.click(first);

    await waitFor(() => expect(gets()).toBe(before + 1));
  });
});
