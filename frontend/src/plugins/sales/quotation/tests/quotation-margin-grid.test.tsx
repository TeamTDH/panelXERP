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

const TAGS = ["MSB-01", "DB-02", "LP-03"];

/** Three panels at margin 0, as the server stores a fresh draft. */
function lines(margins: readonly number[] = [0, 0, 0]) {
  return TAGS.map((tag, index) => ({
    id: index + 1,
    tag,
    description: null,
    quantity: 1,
    unitCost: 100000,
    marginPercent: margins[index],
    unitPrice: 100000,
    amount: 100000,
    bomLines: [],
    costLines: [],
  }));
}

function detail(options: { status?: string; margins?: number[] } = {}) {
  const { status = "draft", margins } = options;
  return {
    id: 9,
    code: "03-08092026/BG",
    requestId: 5,
    estimateId: 7,
    latestVer: 1,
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
    versions: [{ ver: 1, status, total: 300000 }],
    current: {
      id: 91,
      quotationId: 9,
      ver: 1,
      status,
      estimateRevisionId: 71,
      estimateRevision: 1,
      discountType: "percent",
      discountValue: 0,
      vatRate: 8,
      subtotal: 300000,
      discountAmount: 0,
      taxable: 300000,
      vatAmount: 24000,
      total: 324000,
      terms: ["Warranty 12 months"],
      lines: lines(margins),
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

beforeEach(() => {
  vi.clearAllMocks();
  client.clear();
  granted.value = new Set([
    QuotationPermission.read,
    QuotationPermission.update,
  ]);
  respond(detail());
});

afterEach(cleanup);

const label = (index: number) => `Biên lợi nhuận của tủ ${TAGS[index]}`;
const cell = (index: number) =>
  screen.getByLabelText(label(index)) as HTMLInputElement;
const values = () => [0, 1, 2].map((index) => cell(index).value);
const invalid = () =>
  [0, 1, 2].map((index) => cell(index).getAttribute("aria-invalid") === "true");
const undoButton = () => screen.getByRole("button", { name: "Hoàn tác" });
const saveButton = () => screen.getByRole("button", { name: "Lưu giá" });

/** Focuses the cell, as a click would, then pastes `text` into it. */
function pasteAt(index: number, text: string) {
  act(() => cell(index).focus());
  return fireEvent.paste(cell(index), {
    clipboardData: { getData: () => text },
  });
}

/** Selects from the cell down by `rows` with Shift+ArrowDown. */
function selectDown(index: number, rows: number) {
  act(() => cell(index).focus());
  for (let step = 0; step < rows; step += 1) {
    fireEvent.keyDown(cell(index), { key: "ArrowDown", shiftKey: true });
  }
}

async function ready() {
  renderPage();
  await screen.findByTestId("quotation-total");
}

describe("the margin column as a grid", () => {
  it("dán nhiều tủ một bước hoàn tác", async () => {
    await ready();

    pasteAt(0, "10\n20\n30");

    expect(values()).toEqual(["10", "20", "30"]);
    fireEvent.click(undoButton());
    expect(values()).toEqual(["0", "0", "0"]);
    expect(undoButton()).toBeDisabled();
  });

  it("điền khối bằng một giá trị", async () => {
    await ready();
    selectDown(0, 2);

    pasteAt(0, "15");

    expect(values()).toEqual(["15", "15", "15"]);
    fireEvent.click(undoButton());
    expect(values()).toEqual(["0", "0", "0"]);
  });

  it("Ctrl+Enter điền giá trị ô đang chọn vào cả khối", async () => {
    await ready();
    pasteAt(0, "7");
    selectDown(0, 2);

    fireEvent.keyDown(cell(0), { key: "Enter", ctrlKey: true });

    expect(values()).toEqual(["7", "7", "7"]);
  });

  it("chọn bằng kéo chuột và bằng Shift+click", async () => {
    await ready();
    const td = (index: number) => cell(index).closest("td") as HTMLElement;

    fireEvent.mouseDown(td(0));
    fireEvent.mouseEnter(td(1), { buttons: 1 });
    fireEvent.mouseUp(td(1));
    pasteAt(0, "9");
    expect(values()).toEqual(["9", "9", "0"]);

    fireEvent.mouseDown(td(2));
    fireEvent.mouseUp(td(2));
    fireEvent.mouseDown(td(0), { shiftKey: true });
    fireEvent.mouseUp(td(0));
    pasteAt(2, "4");
    expect(values()).toEqual(["4", "4", "4"]);
  });

  it("không kéo tiếp khi nút chuột đã nhả mà mouseup không tới", async () => {
    await ready();
    const td = (index: number) => cell(index).closest("td") as HTMLElement;

    fireEvent.mouseDown(td(0));
    fireEvent.mouseEnter(td(1), { buttons: 0 });
    pasteAt(0, "9");

    expect(values()).toEqual(["9", "0", "0"]);
  });

  it("Enter và mũi tên xuống chuyển sang tủ kế", async () => {
    await ready();
    act(() => cell(0).focus());

    fireEvent.keyDown(cell(0), { key: "Enter" });
    expect(document.activeElement).toBe(cell(1));
    fireEvent.keyDown(cell(1), { key: "ArrowUp" });
    expect(document.activeElement).toBe(cell(0));
  });

  it("1e2 và 0x10 bị bác, .5 đọc là 0,5", async () => {
    await ready();

    pasteAt(0, "1e2\n0x10\n.5");

    expect(values()).toEqual(["0", "0", "0,5"]);
    expect(invalid()).toEqual([true, true, false]);
  });

  it("0 được nhận", async () => {
    await ready();
    pasteAt(0, "5");

    pasteAt(0, "0");

    expect(cell(0).value).toBe("0");
    expect(invalid()).toEqual([false, false, false]);
  });

  it("giá trị sai đánh dấu ô và không vào nháp", async () => {
    await ready();

    pasteAt(0, "-3\nabc\n1001");
    expect(values()).toEqual(["0", "0", "0"]);
    expect(invalid()).toEqual([true, true, true]);

    pasteAt(0, "1.234");
    expect(cell(0).value).toBe("0");
    expect(invalid()).toEqual([true, false, false]);
    expect(undoButton()).toBeDisabled();
  });

  it("dấu phẩy thập phân, phần trăm và dấu chấm hàng nghìn", async () => {
    await ready();

    pasteAt(0, "1,5\n1.5\n10%");
    expect(values()).toEqual(["1,5", "1,5", "10"]);

    pasteAt(0, "1.000");
    expect(cell(0).value).toBe("1");
  });

  it("chỉ lấy cột đầu của dữ liệu nhiều cột", async () => {
    await ready();

    pasteAt(0, "10\t99\n20\t88");

    expect(values()).toEqual(["10", "20", "0"]);
  });

  it("thông báo ô bị bỏ qua, Lưu vẫn bật", async () => {
    await ready();

    pasteAt(0, "10\nabc");

    expect(screen.getByRole("status")).toHaveTextContent(/1 ô bị bỏ qua/);
    expect(invalid()).toEqual([false, true, false]);
    expect(saveButton()).toBeEnabled();
  });

  it("dấu đỏ và thông báo xoá khi gõ, hoàn tác và làm lại", async () => {
    await ready();

    pasteAt(0, "10\nabc");
    fireEvent.click(undoButton());
    expect(invalid()).toEqual([false, false, false]);
    expect(screen.queryByRole("status")).toBeNull();

    pasteAt(0, "10\nabc");
    fireEvent.change(cell(1), { target: { value: "5" } });
    expect(invalid()).toEqual([false, false, false]);
    expect(screen.queryByRole("status")).toBeNull();

    pasteAt(2, "x");
    fireEvent.click(undoButton());
    fireEvent.click(screen.getByRole("button", { name: "Làm lại" }));
    expect(invalid()).toEqual([false, false, false]);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("dấu đỏ xoá sau Lưu thành công", async () => {
    apiPatch.mockImplementation(() => {
      const saved = detail({ margins: [10, 0, 30] });
      respond(saved);
      return Promise.resolve({ data: saved });
    });
    await ready();
    pasteAt(0, "10\nabc\n30");
    expect(invalid()).toEqual([false, true, false]);

    fireEvent.click(saveButton());

    await waitFor(() => expect(invalid()).toEqual([false, false, false]));
    expect(screen.queryByRole("status")).toBeNull();
    expect(apiPatch).toHaveBeenCalledWith(
      "/sales/quotations/9",
      expect.objectContaining({
        lines: [
          { lineId: 1, marginPercent: 10 },
          { lineId: 2, marginPercent: 0 },
          { lineId: 3, marginPercent: 30 },
        ],
      }),
    );
  });

  it("copy ra dấu phẩy", async () => {
    await ready();
    pasteAt(0, "12.5");
    selectDown(0, 1);
    const setData = vi.fn();

    fireEvent.copy(cell(0), { clipboardData: { setData } });

    expect(setData).toHaveBeenCalledWith("text/plain", "12,5\n0");
  });

  it("dán vào ô chiết khấu không chạm biên lợi nhuận", async () => {
    await ready();
    const discount = screen.getByLabelText("Giá trị chiết khấu");
    act(() => discount.focus());

    const untouched = fireEvent.paste(discount, {
      clipboardData: { getData: () => "5\n6\n7" },
    });

    expect(untouched).toBe(true);
    expect(values()).toEqual(["0", "0", "0"]);
    expect(undoButton()).toBeDisabled();
  });

  it("bản chỉ đọc không nhận dán", async () => {
    granted.value = new Set([QuotationPermission.read]);
    await ready();

    expect(screen.queryByLabelText(label(0))).toBeNull();
    expect(screen.queryByRole("button", { name: "Hoàn tác" })).toBeNull();
  });
});
