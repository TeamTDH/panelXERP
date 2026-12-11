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

import viCommon from "@/kernel/langs/vi/common.json";
import viEstimate from "@/kernel/langs/vi/estimate.json";
import viModal from "@/kernel/langs/vi/modal.json";
import viStatus from "@/kernel/langs/vi/status.json";

import { ItemPermission } from "@plugins/catalog/item/permissions/item-permission.keys";
import { EstimateDetailPage } from "@plugins/sales/estimate/components/EstimateDetailPage";
import {
  toPricingPayload,
  UNIT_COST_SAVE_MAX,
} from "@plugins/sales/estimate/components/PricingSaveBar";
import { estimateQueryKeys } from "@plugins/sales/estimate/constants";
import { EstimatePermission } from "@plugins/sales/estimate/permissions/estimate-permission.keys";

const apiGet = vi.hoisted(() => vi.fn());
const apiPost = vi.hoisted(() => vi.fn());
const apiPatch = vi.hoisted(() => vi.fn());
const apiDelete = vi.hoisted(() => vi.fn());
const showError = vi.hoisted(() => vi.fn());
const granted = vi.hoisted(() => ({ value: new Set<string>() }));
const actorUser = vi.hoisted(() => ({
  value: { id: 11, role: "sales" } as { id: number; role: string },
}));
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
    user: actorUser.value,
    logout: vi.fn(),
  }),
  useOptionalAuth: () => ({ can, permissions: [...granted.value] }),
}));

// The toast host is not mounted in a page test, so the notifier is observed directly.
vi.mock("@/kernel/core/contexts/NotificationContext", () => ({
  useNotification: () => ({
    showSuccess: vi.fn(),
    showError,
    showInfo: vi.fn(),
    showWarning: vi.fn(),
  }),
  NotificationProvider: ({ children }: { children: React.ReactNode }) =>
    children,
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

interface DetailOptions {
  status?: "draft" | "submitted" | "superseded";
  pricedAt?: string | null;
  requestStatus?: string;
  latestRevision?: number;
  revision?: number;
}

function bomLine(id: number, itemCode: string, unitCost: number) {
  return {
    id,
    itemId: id + 100,
    itemCode,
    itemName: itemCode,
    itemBrand: null,
    itemUnit: "Cái",
    quantity: 2,
    unitCost,
    amount: unitCost * 2,
    note: null,
  };
}

function detail(options: DetailOptions = {}) {
  const {
    status = "submitted",
    pricedAt = null,
    requestStatus = "estimated",
    latestRevision = 1,
    revision = 1,
  } = options;
  return {
    id: 7,
    code: "DT_2027_0001",
    requestId: 5,
    status: status === "draft" ? "draft" : "submitted",
    latestRevision,
    total: 1000000,
    request: {
      id: 5,
      code: "YC_2027_0001",
      title: "Panel line control cabinet",
      status: requestStatus,
      customerName: "Alpha Panels",
      salesOwnerId: 11,
      salesOwnerName: "Sales A",
      assignedEngineerId: 30,
      assignedEngineerName: "Engineer A",
    },
    revisions: Array.from({ length: latestRevision }, (_, index) => ({
      revision: index + 1,
      status: index + 1 === latestRevision ? "submitted" : "superseded",
      total: 1000000,
    })),
    current: {
      id: 70 + revision,
      estimateId: 7,
      revision,
      status,
      updatedAt: "2027-01-05T02:00:00.000Z",
      total: 1000000,
      submittedAt: status === "draft" ? null : "2027-01-05T03:00:00.000Z",
      pricedAt,
      panels: [
        {
          id: 1,
          tag: "MSB-01",
          description: null,
          quantity: 1,
          unitCost: 1000000,
          total: 1000000,
          bomLines: [bomLine(11, "CB-3X4", 24500), bomLine(12, "GLAND", 0)],
          costLines: [
            { id: 21, category: "design", description: null, amount: 500000 },
          ],
        },
      ],
    },
  };
}

function respond(body: object) {
  apiGet.mockImplementation((url: string) =>
    url === "/sales/estimates/7"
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
          status: viStatus,
        }}
      >
        <EstimateDetailPage />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const SALES = [
  EstimatePermission.read,
  EstimatePermission.price,
  ItemPermission.referencePriceRead,
];

const refusal = (status: number, data: object) => ({
  isAxiosError: true,
  response: { status, data },
});

const BULK = "/sales/estimates/7/bom-lines/unit-costs/bulk";
const save = () => screen.getByRole("button", { name: viEstimate.save.save });
const complete = () =>
  screen.getByRole("button", { name: viEstimate.pricing.complete });

/** Types a unit cost into a line's input and leaves the field, as a user does. */
async function typeCost(label: string, value: string) {
  const input = await screen.findByLabelText(label);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
  return input;
}

beforeEach(() => {
  vi.clearAllMocks();
  client.clear();
  actorUser.value = { id: 11, role: "sales" };
  granted.value = new Set(SALES);
  respond(detail());
});

afterEach(cleanup);

describe("the unit cost draft of a pricing sales user", () => {
  it("keeps a typed cost in the draft: leaving the field sends nothing", async () => {
    renderPage();

    await typeCost("Đơn giá GLAND", "15000");

    expect(apiPatch).not.toHaveBeenCalled();
    expect(screen.getByText(viEstimate.save.unsaved)).toBeInTheDocument();
  });

  it("sends only the changed lines in one bulk request, and clears what it sent", async () => {
    apiPatch.mockResolvedValue({ data: detail().current });
    renderPage();
    await typeCost("Đơn giá GLAND", "15000");
    await typeCost("Đơn giá CB-3X4", "24500");

    fireEvent.click(save());

    await waitFor(() => expect(apiPatch).toHaveBeenCalledTimes(1));
    expect(apiPatch).toHaveBeenCalledWith(BULK, {
      items: [{ lineId: 12, unitCost: 15000 }],
    });
    await waitFor(() =>
      expect(screen.getByText(viEstimate.save.clean)).toBeInTheDocument(),
    );
  });

  it("sends nothing and clears the draft when the cost typed back equals the saved one", async () => {
    renderPage();
    await typeCost("Đơn giá GLAND", "15000");
    await typeCost("Đơn giá GLAND", "0");

    fireEvent.click(save());

    expect(apiPatch).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.getByText(viEstimate.save.clean)).toBeInTheDocument(),
    );
    expect(complete()).toBeEnabled();
  });

  it("marks the cell the server refused and keeps the draft", async () => {
    apiPatch.mockRejectedValue(
      refusal(400, {
        errors: [
          { field: "items.0.unitCost", message: "Unit cost is too large." },
        ],
      }),
    );
    renderPage();
    const input = await typeCost("Đơn giá GLAND", "15000");

    fireEvent.click(save());

    await waitFor(() => expect(input).toHaveAttribute("aria-invalid", "true"));
    expect(screen.getByText(viEstimate.save.unsaved)).toBeInTheDocument();
  });

  it.each([409, 404])(
    "drops the cost drafts and says the estimate changed on a %s",
    async (status) => {
      apiPatch.mockRejectedValue(refusal(status, { message: "x" }));
      renderPage();
      await typeCost("Đơn giá GLAND", "15000");

      fireEvent.click(save());

      await waitFor(() =>
        expect(showError).toHaveBeenCalledWith(viEstimate.save.priceStale),
      );
      await waitFor(() =>
        expect(screen.getByText(viEstimate.save.clean)).toBeInTheDocument(),
      );
      expect(screen.getByLabelText("Đơn giá GLAND")).toHaveValue("0");
    },
  );

  it("clears only the costs it sent when another is typed while the save is in flight", async () => {
    let finish: (value: { data: unknown }) => void = () => undefined;
    apiPatch.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    renderPage();
    await typeCost("Đơn giá GLAND", "15000");

    fireEvent.click(save());
    await waitFor(() => expect(apiPatch).toHaveBeenCalledTimes(1));
    await typeCost("Đơn giá CB-3X4", "99000");
    await act(async () => {
      finish({ data: detail().current });
    });

    await waitFor(() =>
      expect(screen.getByLabelText("Đơn giá CB-3X4")).toHaveValue("99.000"),
    );
    expect(screen.getByText(viEstimate.save.unsaved)).toBeInTheDocument();
    expect(complete()).toBeDisabled();
  });

  it("still tells the reader when the 409 refetch shows the revision priced and the bar is gone", async () => {
    apiPatch.mockRejectedValue(refusal(409, { message: "x" }));
    renderPage();
    await typeCost("Đơn giá GLAND", "15000");
    respond(detail({ pricedAt: "2027-01-06T00:00:00.000Z" }));

    fireEvent.click(save());

    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: viEstimate.save.save }),
      ).toBeNull(),
    );
    expect(showError).toHaveBeenCalledWith(viEstimate.save.priceStale);
  });

  it("tells a 400 that names no cell in words and keeps the draft", async () => {
    apiPatch.mockRejectedValue(
      refusal(400, { message: ["items must not be empty"] }),
    );
    renderPage();
    await typeCost("Đơn giá GLAND", "15000");

    fireEvent.click(save());

    expect(
      await screen.findByText(viEstimate.save.refused),
    ).toBeInTheDocument();
    expect(screen.getByText(viEstimate.save.unsaved)).toBeInTheDocument();
  });

  it("blocks completing the pricing and a page leave while a cost is only a draft", async () => {
    const add = vi.spyOn(window, "addEventListener");
    renderPage();
    await typeCost("Đơn giá GLAND", "15000");

    expect(complete()).toBeDisabled();
    expect(add.mock.calls.some(([type]) => type === "beforeunload")).toBe(true);
    add.mockRestore();
  });

  it("undoes a typed cost with Ctrl+Z", async () => {
    renderPage();
    const input = await typeCost("Đơn giá GLAND", "15000");
    expect(input).toHaveValue("15.000");

    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });

    await waitFor(() => expect(input).toHaveValue("0"));
  });

  it("drops the cost drafts when the revision stops being priceable", async () => {
    renderPage();
    await typeCost("Đơn giá GLAND", "15000");

    act(() => {
      client.setQueryData(
        estimateQueryKeys.detail(7, undefined),
        detail({ pricedAt: "2027-01-06T00:00:00.000Z" }),
      );
    });
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: viEstimate.save.save }),
      ).toBeNull(),
    );
    act(() => {
      client.setQueryData(estimateQueryKeys.detail(7, undefined), detail());
    });

    expect(await screen.findByLabelText("Đơn giá GLAND")).toHaveValue("0");
    expect(complete()).toBeEnabled();
  });
});

const AMOUNT = "Số tiền Thiết kế";

/** The confirm button of the delete dialog; its close icon carries the same name. */
const confirmDelete = async () => {
  const buttons = await screen.findAllByRole("button", { name: "Xoá" });
  return buttons.find((button) => button.textContent === "Xoá") as HTMLElement;
};

/** The revision of `detail()` with its cost line taken out, as a refetch after a delete shows it. */
function withoutCostLines() {
  const body = detail();
  body.current.panels[0].costLines = [];
  return body;
}

describe("the cost line amount draft of a pricing sales user", () => {
  it("keeps a typed amount in the draft: leaving the field sends nothing", async () => {
    renderPage();

    await typeCost(AMOUNT, "600000");

    expect(apiPatch).not.toHaveBeenCalled();
    expect(screen.getByText(viEstimate.save.unsaved)).toBeInTheDocument();
    expect(complete()).toBeDisabled();
  });

  it("sends amounts with unit costs in one request, and only the amounts when no cost changed", async () => {
    apiPatch.mockResolvedValue({ data: detail().current });
    renderPage();
    await typeCost("Đơn giá GLAND", "15000");
    await typeCost(AMOUNT, "600000");

    fireEvent.click(save());

    await waitFor(() => expect(apiPatch).toHaveBeenCalledTimes(1));
    expect(apiPatch).toHaveBeenCalledWith(BULK, {
      items: [{ lineId: 12, unitCost: 15000 }],
      costLines: [{ lineId: 21, amount: 600000 }],
    });
    await waitFor(() =>
      expect(screen.getByText(viEstimate.save.clean)).toBeInTheDocument(),
    );

    await typeCost(AMOUNT, "700000");
    fireEvent.click(save());

    await waitFor(() => expect(apiPatch).toHaveBeenCalledTimes(2));
    expect(apiPatch).toHaveBeenLastCalledWith(BULK, {
      costLines: [{ lineId: 21, amount: 700000 }],
    });
  });

  it("sends nothing and clears the draft when the amount typed back equals the saved one", async () => {
    renderPage();
    await typeCost(AMOUNT, "600000");
    await typeCost(AMOUNT, "500000");

    fireEvent.click(save());

    expect(apiPatch).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.getByText(viEstimate.save.clean)).toBeInTheDocument(),
    );
    expect(complete()).toBeEnabled();
  });

  it("marks the cell the server names in either list", async () => {
    apiPatch.mockRejectedValue(
      refusal(400, {
        errors: [
          { field: "items.0.unitCost", message: "Unit cost is too large." },
          { field: "costLines.0.amount", message: "Amount is too large." },
        ],
      }),
    );
    renderPage();
    const cost = await typeCost("Đơn giá GLAND", "15000");
    const amount = await typeCost(AMOUNT, "600000");

    fireEvent.click(save());

    await waitFor(() => expect(amount).toHaveAttribute("aria-invalid", "true"));
    expect(cost).toHaveAttribute("aria-invalid", "true");
  });

  it("tells a 400 that names no cell (a total beyond the cap) in words and keeps the draft", async () => {
    apiPatch.mockRejectedValue(
      refusal(400, { message: "The estimate total is too large." }),
    );
    renderPage();
    await typeCost(AMOUNT, "600000");

    fireEvent.click(save());

    expect(
      await screen.findByText(viEstimate.save.refused),
    ).toBeInTheDocument();
    expect(screen.getByText(viEstimate.save.unsaved)).toBeInTheDocument();
  });

  it("drops the amount and the unit cost drafts on a 404", async () => {
    apiPatch.mockRejectedValue(refusal(404, { message: "x" }));
    renderPage();
    await typeCost("Đơn giá GLAND", "15000");
    await typeCost(AMOUNT, "600000");

    fireEvent.click(save());

    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(viEstimate.save.priceStale),
    );
    await waitFor(() =>
      expect(screen.getByText(viEstimate.save.clean)).toBeInTheDocument(),
    );
    expect(screen.getByLabelText(AMOUNT)).toHaveValue("500.000");
    expect(screen.getByLabelText("Đơn giá GLAND")).toHaveValue("0");
  });

  it("drops the draft of a cost line once it is deleted, so completing the pricing is not locked", async () => {
    apiDelete.mockResolvedValue({ data: withoutCostLines().current });
    renderPage();
    await typeCost(AMOUNT, "600000");

    fireEvent.click(
      screen.getByRole("button", { name: "Xoá chi phí Thiết kế" }),
    );
    fireEvent.click(await confirmDelete());

    await waitFor(() => expect(apiDelete).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByText(viEstimate.save.clean)).toBeInTheDocument(),
    );
    expect(complete()).toBeEnabled();
  });

  it("keeps the draft when deleting the cost line fails", async () => {
    apiDelete.mockRejectedValue(refusal(409, { message: "x" }));
    renderPage();
    await typeCost(AMOUNT, "600000");

    fireEvent.click(
      screen.getByRole("button", { name: "Xoá chi phí Thiết kế" }),
    );
    fireEvent.click(await confirmDelete());

    await waitFor(() => expect(apiDelete).toHaveBeenCalledTimes(1));
    expect(screen.getByText(viEstimate.save.unsaved)).toBeInTheDocument();
    expect(screen.getByLabelText(AMOUNT)).toHaveValue("600.000");
  });

  it("drops the draft of a cost line that a refetch no longer has", async () => {
    renderPage();
    await typeCost(AMOUNT, "600000");

    act(() => {
      client.setQueryData(
        estimateQueryKeys.detail(7, undefined),
        withoutCostLines(),
      );
    });

    await waitFor(() =>
      expect(screen.getByText(viEstimate.save.clean)).toBeInTheDocument(),
    );
    expect(complete()).toBeEnabled();
  });
});

describe("toPricingPayload", () => {
  const revision = detail().current as never;

  it("lists changed lines, skips equal ones and names invalid cells", () => {
    const payload = toPricingPayload(
      {
        "bom:12:unitCost": "15000",
        "bom:11:unitCost": "24500",
        "bom:99:unitCost": "5",
      },
      revision,
    );

    expect(payload.items).toEqual([{ lineId: 12, unitCost: 15000 }]);
    expect(payload.invalidKeys).toEqual([]);
    expect(
      toPricingPayload({ "bom:12:unitCost": "-1" }, revision).invalidKeys,
    ).toEqual(["bom:12:unitCost"]);
  });

  it("carries cost line amounts beside unit costs and ignores quantity drafts", () => {
    const payload = toPricingPayload(
      {
        "cost:21:amount": "9000",
        "bom:12:quantity": "5",
        "bom:12:unitCost": "300",
      },
      revision,
    );

    expect(payload.items).toEqual([{ lineId: 12, unitCost: 300 }]);
    expect(payload.costLines).toEqual([{ lineId: 21, amount: 9000 }]);
    expect(payload.itemKeys).toEqual(["bom:12:unitCost"]);
    expect(payload.costKeys).toEqual(["cost:21:amount"]);
    expect(payload.invalidKeys).toEqual([]);
  });

  it.each(["1.5", "abc", "-1", "1000000000001", ""])(
    "marks the cost line amount %s as invalid",
    (raw) => {
      const payload = toPricingPayload({ "cost:21:amount": raw }, revision);

      expect(payload.invalidKeys).toEqual(["cost:21:amount"]);
      expect(payload.costLines).toEqual([]);
    },
  );

  it("skips an amount equal to the saved one and an amount of a line that is gone", () => {
    const payload = toPricingPayload(
      { "cost:21:amount": "500000", "cost:99:amount": "5" },
      revision,
    );

    expect(payload.costLines).toEqual([]);
    expect(payload.invalidKeys).toEqual([]);
  });

  it("counts every changed line against the cap the server allows", () => {
    expect(UNIT_COST_SAVE_MAX).toBe(1000);
  });
});
