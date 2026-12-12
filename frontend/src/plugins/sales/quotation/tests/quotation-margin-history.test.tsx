import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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

import { NotificationProvider } from "@/kernel/core/contexts/NotificationContext";
import viCommon from "@/kernel/langs/vi/common.json";
import viEstimate from "@/kernel/langs/vi/estimate.json";
import viModal from "@/kernel/langs/vi/modal.json";
import viQuotation from "@/kernel/langs/vi/quotation.json";
import viStatus from "@/kernel/langs/vi/status.json";

import { QuotationDetailPage } from "@plugins/sales/quotation/components/QuotationDetailPage";
import { QuotationPricingEditor } from "@plugins/sales/quotation/components/QuotationPricingEditor";
import { QuotationPermission } from "@plugins/sales/quotation/permissions/quotation-permission.keys";

const apiGet = vi.hoisted(() => vi.fn());
const apiPatch = vi.hoisted(() => vi.fn());
const granted = vi.hoisted(() => ({ value: new Set<string>() }));
const can = vi.hoisted(() =>
  vi.fn((permission: string) => granted.value.has(permission)),
);

vi.mock("@/kernel/core/api/api", () => ({
  default: { get: apiGet, patch: apiPatch, post: vi.fn(), delete: vi.fn() },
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
  useParams: () => ({ id: "9" }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/kernel/i18n/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/sales/quotations/9",
  Link: ({ children }: { children: React.ReactNode }) => children,
}));

function bom(id: number, code: string, name: string, quantity: number) {
  return {
    id,
    itemCode: code,
    itemName: name,
    itemBrand: "Schneider",
    itemUnit: "Cái",
    quantity,
    unitCost: 10000,
    amount: Math.round(quantity * 10000),
  };
}

/** The two-panel worked example at margin 0, as the server stores a fresh draft. */
function lines() {
  return [
    {
      id: 1,
      tag: "MSB-01",
      description: "Main board",
      quantity: 2,
      unitCost: 1234567,
      marginPercent: 0,
      unitPrice: 1234567,
      amount: 2469134,
      bomLines: [
        bom(11, "CB-3X4", "Cable 3x4", 12.5),
        bom(12, "MCCB-3P", "MCCB 3P", 3),
      ],
      costLines: [{ id: 21, category: "design", description: null }],
    },
    {
      id: 2,
      tag: "DB-02",
      description: null,
      quantity: 1,
      unitCost: 500000,
      marginPercent: 0,
      unitPrice: 500000,
      amount: 500000,
      bomLines: [bom(13, "RELAY", "Relay", 2)],
      costLines: [],
    },
  ];
}

interface DetailOptions {
  status?: string;
  ver?: number;
  latestVer?: number;
}

function detail(options: DetailOptions = {}) {
  const { status = "draft", ver = 1, latestVer = 1 } = options;
  return {
    id: 9,
    code: "03-08092026/BG",
    requestId: 5,
    estimateId: 7,
    latestVer,
    request: {
      id: 5,
      code: "YC_2026_0001",
      title: "Panel line control cabinet",
      status: "estimated",
      customerId: 3,
      customerName: "Alpha Panels",
      salesOwnerId: 11,
      salesOwnerName: "Sales A",
    },
    versions: Array.from({ length: latestVer }, (_, index) => ({
      ver: index + 1,
      status: index + 1 === latestVer ? status : "closed",
      total: 3206665,
    })),
    current: {
      id: 90 + ver,
      quotationId: 9,
      ver,
      status,
      estimateRevisionId: 71,
      estimateRevision: 1,
      discountType: "percent",
      discountValue: 0,
      vatRate: 8,
      subtotal: 2969134,
      discountAmount: 0,
      taxable: 2969134,
      vatAmount: 237531,
      total: 3206665,
      terms: ["Warranty 12 months"],
      lines: lines(),
    },
  };
}

function respond(body: object) {
  apiGet.mockImplementation((url: string) =>
    url === "/sales/quotations/9"
      ? Promise.resolve({ data: body })
      : Promise.resolve({ data: null }),
  );
}

const client = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});

function renderPage() {
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider
        locale="vi"
        messages={{
          common: viCommon,
          estimate: viEstimate,
          modal: viModal,
          quotation: viQuotation,
          status: viStatus,
        }}
      >
        <NotificationProvider>
          <QuotationDetailPage />
        </NotificationProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

function grant(...permissions: string[]) {
  granted.value = new Set(permissions);
}

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  vi.clearAllMocks();
  client.clear();
  grant(QuotationPermission.read, QuotationPermission.update);
  respond(detail());
});

afterEach(cleanup);

const MSB = "Biên lợi nhuận của tủ MSB-01";
const undoButton = () => screen.getByRole("button", { name: "Hoàn tác" });
const redoButton = () => screen.getByRole("button", { name: "Làm lại" });
const saveButton = () => screen.getByRole("button", { name: "Lưu giá" });
const marginValue = (label = MSB) =>
  (screen.getByLabelText(label) as HTMLInputElement).value;

/** The version with the margin of panel 1 stored as `margin`, as the server answers after a save. */
function storedMargin(margin: number) {
  const stored = detail();
  return {
    ...stored,
    current: {
      ...stored.current,
      lines: stored.current.lines.map((line) =>
        line.id === 1 ? { ...line, marginPercent: margin } : line,
      ),
    },
  };
}

describe("the margin draft of a draft quotation", () => {
  it("undoes and redoes a typed margin, and Save follows", async () => {
    renderPage();
    await screen.findByTestId("quotation-total");
    expect(undoButton()).toBeDisabled();

    type(MSB, "12.5");
    expect(undoButton()).toBeEnabled();
    expect(saveButton()).toBeEnabled();

    fireEvent.click(undoButton());
    expect(marginValue()).toBe("0");
    expect(saveButton()).toBeDisabled();

    fireEvent.click(redoButton());
    expect(marginValue()).toBe("12,5");
    fireEvent.click(saveButton());
    await waitFor(() => expect(apiPatch).toHaveBeenCalledTimes(1));
    expect(apiPatch).toHaveBeenCalledWith(
      "/sales/quotations/9",
      expect.objectContaining({
        lines: [
          { lineId: 1, marginPercent: 12.5 },
          { lineId: 2, marginPercent: 0 },
        ],
      }),
    );
  });

  it("answers Ctrl+Z and Ctrl+Y from a focused margin input and from the bare page", async () => {
    renderPage();
    await screen.findByTestId("quotation-total");
    const input = screen.getByLabelText(MSB);
    act(() => input.focus());
    type(MSB, "12.5");

    fireEvent.keyDown(input, { key: "z", ctrlKey: true });
    expect(marginValue()).toBe("0");

    fireEvent.keyDown(document.body, { key: "y", ctrlKey: true });
    expect(marginValue()).toBe("12,5");
  });

  it("keeps discount and VAT outside the history", async () => {
    renderPage();
    await screen.findByTestId("quotation-total");

    type("Giá trị chiết khấu", "5");
    expect(undoButton()).toBeDisabled();

    type(MSB, "12.5");
    fireEvent.click(undoButton());

    expect(marginValue()).toBe("0");
    expect(
      (screen.getByLabelText("Giá trị chiết khấu") as HTMLInputElement).value,
    ).toBe("5");
  });

  it("leaves Undo off after a Save and never brings back a value from before it", async () => {
    apiPatch.mockImplementation(() => {
      const saved = storedMargin(12.5);
      respond(saved);
      return Promise.resolve({ data: saved });
    });
    renderPage();
    await screen.findByTestId("quotation-total");
    type(MSB, "5");
    type(MSB, "12.5");

    fireEvent.click(saveButton());

    await waitFor(() => expect(undoButton()).toBeDisabled());
    expect(marginValue()).toBe("12,5");

    type(MSB, "7");
    fireEvent.click(undoButton());
    expect(marginValue()).toBe("12,5");
    expect(undoButton()).toBeDisabled();
  });

  it("keeps a typed margin when the version is read again after a Save that failed", async () => {
    apiPatch.mockRejectedValue({
      isAxiosError: true,
      response: { status: 500, data: { message: "x" } },
    });
    renderPage();
    await screen.findByTestId("quotation-total");
    type(MSB, "12.5");
    fireEvent.click(saveButton());
    await waitFor(() => expect(apiPatch).toHaveBeenCalledTimes(1));
    const reads = apiGet.mock.calls.length;

    // A terms Save hands the page a new version (new terms) with the same margins.
    const stored = detail();
    respond({
      ...stored,
      current: { ...stored.current, terms: ["Warranty 24 months"] },
    });
    await act(async () => {
      await client.invalidateQueries();
    });
    await waitFor(() =>
      expect(apiGet.mock.calls.length).toBeGreaterThan(reads),
    );

    expect(marginValue()).toBe("12,5");
    expect(saveButton()).toBeEnabled();
  });

  it("keeps a margin whose Save failed when a later read changes another panel's margin", async () => {
    apiPatch.mockRejectedValue({
      isAxiosError: true,
      response: { status: 500, data: { message: "x" } },
    });
    renderPage();
    await screen.findByTestId("quotation-total");
    type(MSB, "12.5");
    fireEvent.click(saveButton());
    await waitFor(() => expect(apiPatch).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(saveButton()).toBeEnabled());
    const reads = apiGet.mock.calls.length;

    // Someone else priced panel 2 meanwhile: the stored margins now differ.
    const stored = detail();
    respond({
      ...stored,
      current: {
        ...stored.current,
        lines: stored.current.lines.map((line) =>
          line.id === 2 ? { ...line, marginPercent: 3 } : line,
        ),
      },
    });
    await act(async () => {
      await client.invalidateQueries();
    });
    await waitFor(() =>
      expect(apiGet.mock.calls.length).toBeGreaterThan(reads),
    );

    // The read is on screen once panel 2 shows it; only then is panel 1 worth judging.
    await waitFor(() =>
      expect(marginValue("Biên lợi nhuận của tủ DB-02")).toBe("3"),
    );
    expect(marginValue()).toBe("12,5");
  });

  it("does nothing on Ctrl+Z while a Save is in flight", async () => {
    apiPatch.mockReturnValue(new Promise(() => undefined));
    renderPage();
    await screen.findByTestId("quotation-total");
    type(MSB, "12.5");
    fireEvent.click(saveButton());
    await waitFor(() => expect(apiPatch).toHaveBeenCalledTimes(1));

    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });

    expect(marginValue()).toBe("12,5");
    expect(undoButton()).toBeDisabled();
  });

  it("does not count 1.50 over a stored 1.5 as a change", async () => {
    respond(storedMargin(1.5));
    renderPage();
    await screen.findByTestId("quotation-total");

    type(MSB, "1.50");

    expect(saveButton()).toBeDisabled();
  });
});

describe("the margin history of a version that is not a draft", () => {
  it("has no Undo and no Redo", async () => {
    respond(detail({ status: "approved" }));
    renderPage();

    await screen.findByTestId("quotation-total");

    expect(screen.queryByRole("button", { name: "Hoàn tác" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Làm lại" })).toBeNull();
  });
});

describe("a margin Save that fails before the editor ever shows it in flight", () => {
  it("keeps the typed margin through a later read", () => {
    type Version = React.ComponentProps<
      typeof QuotationPricingEditor
    >["version"];
    const version = detail().current as unknown as Version;
    const editor = (shown: Version) => (
      <NextIntlClientProvider
        locale="vi"
        messages={{
          common: viCommon,
          estimate: viEstimate,
          quotation: viQuotation,
        }}
      >
        <QuotationPricingEditor
          version={shown}
          editable
          saving={false}
          onSave={(_dto, onError) => onError()}
        />
      </NextIntlClientProvider>
    );
    const view = render(editor(version));
    type(MSB, "12.5");
    fireEvent.click(saveButton());

    // Someone else priced panel 2: the stored margins change, the typed one must stay.
    view.rerender(
      editor({
        ...version,
        lines: version.lines.map((line) =>
          line.id === 2 ? { ...line, marginPercent: 3 } : line,
        ),
      }),
    );

    expect(marginValue()).toBe("12,5");
  });
});
