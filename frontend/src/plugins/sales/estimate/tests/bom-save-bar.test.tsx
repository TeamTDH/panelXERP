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
import React, { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NotificationProvider } from "@/kernel/core/contexts/NotificationContext";
import viCommon from "@/kernel/langs/vi/common.json";
import viEstimate from "@/kernel/langs/vi/estimate.json";
import viModal from "@/kernel/langs/vi/modal.json";
import viStatus from "@/kernel/langs/vi/status.json";

import { ItemPermission } from "@plugins/catalog/item/permissions/item-permission.keys";
import {
  BomSaveBar,
  toBulkPayload,
} from "@plugins/sales/estimate/components/BomSaveBar";
import { EstimateDetailPage } from "@plugins/sales/estimate/components/EstimateDetailPage";
import { useEstimateEditor } from "@plugins/sales/estimate/hooks/useEstimateEditor";
import { EstimatePermission } from "@plugins/sales/estimate/permissions/estimate-permission.keys";

import type { EstimateRevision } from "@plugins/sales/estimate/types";

const apiGet = vi.hoisted(() => vi.fn());
const apiPost = vi.hoisted(() => vi.fn());
const apiPatch = vi.hoisted(() => vi.fn());
const apiDelete = vi.hoisted(() => vi.fn());
const granted = vi.hoisted(() => ({ value: new Set<string>() }));
const actorUser = vi.hoisted(() => ({
  value: { id: 30, role: "engineer" } as { id: number; role: string },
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

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "7" }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/kernel/i18n/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/sales/estimates/7",
  Link: ({ children }: { children: React.ReactNode }) => children,
}));

/** The two-panel fixture of the totals specs: 12.573.708 VND in all. */
function panels(overrides: { emptyB?: boolean } = {}) {
  return [
    {
      id: 1,
      tag: "MSB-01",
      description: "Main board",
      quantity: 2,
      unitCost: 5756353,
      total: 11512706,
      bomLines: [
        line(11, "CB-3X4", "Cable 3x4", 12.5, 24500, 306250),
        line(12, "MCCB-3P", "MCCB 3P", 3, 1250000.5, 3750002),
        line(13, "GLAND", "Gland", 1.005, 100, 101),
      ],
      costLines: [
        { id: 21, category: "design", description: null, amount: 500000 },
        { id: 22, category: "labor", description: null, amount: 1200000 },
      ],
    },
    {
      id: 2,
      tag: "MSB-02",
      description: null,
      quantity: 1,
      unitCost: 1061002,
      total: 1061002,
      bomLines: overrides.emptyB
        ? []
        : [
            line(14, "BUSBAR", "Busbar", 7.25, 80000, 580000),
            line(15, "RELAY", "Relay", 2, 15500.75, 31002),
          ],
      costLines: [
        { id: 23, category: "installation", description: null, amount: 300000 },
        { id: 24, category: "transport", description: null, amount: 150000 },
      ],
    },
  ];
}

function line(
  id: number,
  itemCode: string,
  itemName: string,
  quantity: number,
  unitCost: number,
  amount: number,
) {
  return {
    id,
    itemId: id + 100,
    itemCode,
    itemName,
    itemBrand: "Schneider",
    itemUnit: "Cái",
    quantity,
    unitCost,
    amount,
    note: null,
  };
}

interface DetailOptions {
  status?: "draft" | "submitted" | "superseded";
  latestRevision?: number;
  revision?: number;
  requestStatus?: string;
  emptyB?: boolean;
}

function detail(options: DetailOptions = {}) {
  const {
    status = "draft",
    latestRevision = 1,
    revision = 1,
    requestStatus = "estimating",
    emptyB = false,
  } = options;
  // The header and the latest revision list say `submitted` even while an older one is shown.
  const headerStatus = status === "superseded" ? "submitted" : status;
  return {
    id: 7,
    code: "DT_2027_0001",
    requestId: 5,
    status: headerStatus,
    latestRevision,
    total: 12573708,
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
      status: index + 1 === latestRevision ? headerStatus : "superseded",
      total: 12573708,
    })),
    current: {
      id: 70 + revision,
      estimateId: 7,
      revision,
      status,
      updatedAt: "2027-01-05T02:00:00.000Z",
      total: 12573708,
      submittedAt: status === "draft" ? null : "2027-01-05T03:00:00.000Z",
      panels: panels({ emptyB }),
    },
  };
}

function respond(body: object) {
  apiGet.mockImplementation((url: string) => {
    if (url === "/sales/estimates/7") return Promise.resolve({ data: body });
    return Promise.resolve({ data: null });
  });
}

let queryClient: QueryClient;

function renderPage() {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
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

function grant(...permissions: string[]) {
  granted.value = new Set(permissions);
}

const ENGINEER = [
  EstimatePermission.read,
  EstimatePermission.update,
  EstimatePermission.submit,
  EstimatePermission.create,
];

/** Reads prices, so the figures render; the default actor is the director, who writes any draft. */
const PRICE_READER = [...ENGINEER, ItemPermission.referencePriceRead];

beforeEach(() => {
  vi.clearAllMocks();
  actorUser.value = { id: 50, role: "director" };
  grant(...PRICE_READER);
  respond(detail());
});

afterEach(cleanup);

const quantityInput = () =>
  screen.getByLabelText("Số lượng CB-3X4") as HTMLInputElement;
const saveButton = () => screen.getByRole("button", { name: "Lưu" });
const refusal = (status: number, message: string | string[]) => ({
  isAxiosError: true,
  response: { status, data: { message } },
});

/** Types a quantity into the first line and waits for the grid. */
async function typeQuantity(value: string) {
  renderPage();
  await screen.findByTestId("revision-total");
  fireEvent.change(quantityInput(), { target: { value } });
}

describe("the grid's Save", () => {
  it("shows unsaved and enables save", async () => {
    renderPage();
    await screen.findByTestId("revision-total");
    expect(saveButton()).toBeDisabled();
    expect(screen.getByText("Đã lưu")).toBeInTheDocument();

    fireEvent.change(quantityInput(), { target: { value: "10" } });

    expect(screen.getByText("Có thay đổi chưa lưu")).toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
  });

  it("unit cost draft still blocks submit", async () => {
    grant(
      EstimatePermission.read,
      EstimatePermission.price,
      ItemPermission.referencePriceRead,
    );
    respond(detail({ status: "submitted", requestStatus: "estimated" }));
    renderPage();
    await screen.findByTestId("revision-total");
    const complete = screen.getByRole("button", {
      name: viEstimate.pricing.complete,
    });
    expect(complete).toBeEnabled();

    // A unit cost typed during pricing is an unsaved entry of the old kind, not a grid draft.
    fireEvent.change(screen.getByLabelText("Đơn giá CB-3X4"), {
      target: { value: "1000" },
    });

    expect(
      screen.getByRole("button", { name: viEstimate.pricing.complete }),
    ).toBeDisabled();
  });

  it("pending bulk blocks submit", async () => {
    let finish: (value: unknown) => void = () => undefined;
    apiPatch.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await typeQuantity("10");

    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: viEstimate.submit }),
      ).toBeDisabled(),
    );
    expect(screen.getByRole("button", { name: "Đang lưu..." })).toBeDisabled();
    finish({ data: detail().current });
  });

  it("locks verify and add while dirty, but not delete", async () => {
    await typeQuantity("10");

    expect(screen.getByPlaceholderText(viEstimate.bom.addItem)).toBeDisabled();
    // Deleting only marks the line in the draft, so a draft does not lock it.
    expect(screen.getByLabelText("Xoá dòng CB-3X4")).toBeEnabled();
  });

  it("double click sends once", async () => {
    apiPatch.mockResolvedValue({ data: detail().current });
    await typeQuantity("10");

    // Both clicks land before React re-renders the button as disabled.
    const button = saveButton();
    act(() => {
      fireEvent.click(button);
      fireEvent.click(button);
    });

    await waitFor(() => expect(apiPatch).toHaveBeenCalledTimes(1));
  });

  it("clears the draft after a successful save", async () => {
    apiPatch.mockResolvedValue({
      data: {
        ...detail().current,
        updatedAt: "2027-01-05T02:00:01.000Z",
        panels: panels().map((panel) => ({
          ...panel,
          bomLines: panel.bomLines.map((entry) =>
            entry.id === 11 ? { ...entry, quantity: 10 } : entry,
          ),
        })),
      },
    });
    await typeQuantity("10");

    fireEvent.click(saveButton());

    await screen.findByText("Đã lưu");
    expect(quantityInput().value).toBe("10");
    expect(saveButton()).toBeDisabled();
  });

  it("keeps draft on 409", async () => {
    apiPatch.mockRejectedValue(
      refusal(
        409,
        "The estimate changed since you opened it; reload before saving.",
      ),
    );
    await typeQuantity("10");

    fireEvent.click(saveButton());

    await screen.findByText(/đã được người khác thay đổi/);
    expect(quantityInput().value).toBe("10");
    expect(saveButton()).toBeEnabled();
  });

  it("marks failing row", async () => {
    apiPatch.mockRejectedValue(
      refusal(400, ["update.0.quantity must not be greater than 1000000"]),
    );
    await typeQuantity("10");

    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(quantityInput()).toHaveAttribute("aria-invalid", "true"),
    );
    // Typing into the cell takes the mark away and keeps the draft.
    fireEvent.change(quantityInput(), { target: { value: "11" } });
    expect(quantityInput()).not.toHaveAttribute("aria-invalid");
  });

  it("keeps draft on refetch", async () => {
    await typeQuantity("10");
    const reads = apiGet.mock.calls.length;

    // A background refetch of the revision (focus, reconnect) must not touch the draft.
    await act(() => queryClient.invalidateQueries());

    await waitFor(() =>
      expect(apiGet.mock.calls.length).toBeGreaterThan(reads),
    );
    expect(quantityInput().value).toBe("10");
    expect(screen.getByText("Có thay đổi chưa lưu")).toBeInTheDocument();
  });
});

describe("toBulkPayload", () => {
  const revision = detail().current as unknown as EstimateRevision;

  it("maps drafts to update and create payload", () => {
    const payload = toBulkPayload(
      {
        // Changed quantity and note on a saved line, and an unchanged quantity on another.
        "bom:11:quantity": "10",
        "bom:11:note": " check ",
        "bom:12:quantity": "3",
        // A catalog line and a free-hand line, new in the panel 2.
        "new:-1:panelId": "2",
        "new:-1:itemId": "501",
        "new:-1:quantity": "4",
        "new:-2:panelId": "2",
        "new:-2:itemName": "Cap",
        "new:-2:itemUnit": "m",
        "new:-2:quantity": "2",
      },
      revision,
    );

    expect(payload.dto).toEqual({
      baseUpdatedAt: "2027-01-05T02:00:00.000Z",
      delete: [],
      panels: [],
      update: [{ id: 11, panelId: 1, quantity: 10, note: "check" }],
      create: [
        { panelId: 2, itemId: 501, quantity: 4, note: null },
        {
          panelId: 2,
          itemName: "Cap",
          itemUnit: "m",
          itemBrand: null,
          quantity: 2,
          note: null,
        },
      ],
    });
    expect(payload.invalidKeys).toEqual([]);

    // A quantity the server refuses is reported and not sent.
    expect(
      toBulkPayload({ "bom:11:quantity": "0" }, revision).invalidKeys,
    ).toEqual(["bom:11:quantity"]);
  });

  it("carries deletions and panel quantities, taken from what the revision still has", () => {
    const payload = toBulkPayload(
      {
        "del:11": "1",
        "panel:1:quantity": "3",
        // The panel quantity of panel 2 equals the stored one: nothing to send.
        "panel:2:quantity": "1",
        // A panel and a line the revision no longer has (deleted meanwhile): never sent.
        "panel:99:quantity": "5",
        "del:999": "1",
      },
      revision,
    );

    expect(payload.dto.delete).toEqual([11]);
    expect(payload.dto.panels).toEqual([{ id: 1, quantity: 3 }]);
    expect(payload.panelKeys).toEqual(["panel:1:quantity"]);
    expect(payload.invalidKeys).toEqual([]);
  });

  it("ignores the quantity and note drafts of a line marked for deletion", () => {
    const payload = toBulkPayload(
      { "del:11": "1", "bom:11:quantity": "", "bom:11:note": "x" },
      revision,
    );

    // The cell is read only now and would never be fixed: it must not block the save.
    expect(payload.dto.update).toEqual([]);
    expect(payload.dto.delete).toEqual([11]);
    expect(payload.invalidKeys).toEqual([]);
  });

  it.each(["0", "", "1.5", "abc"])(
    "refuses the panel quantity %j and does not send it",
    (typed) => {
      const payload = toBulkPayload({ "panel:1:quantity": typed }, revision);

      expect(payload.invalidKeys).toEqual(["panel:1:quantity"]);
    },
  );
});

/** The bar on a real editor, so a test can seed drafts the grid will create in a later task. */
describe("the Save bar with deletions and panel quantities", () => {
  const control = {
    editor: null as unknown as ReturnType<typeof useEstimateEditor>,
  };

  function Bar({ revision }: { revision: EstimateRevision }) {
    const editor = useEstimateEditor(7);
    useEffect(() => {
      control.editor = editor;
    });
    return (
      <>
        <BomSaveBar editor={editor} revision={revision} estimateId={7} />
        <pre data-testid="drafts">{JSON.stringify(editor.drafts)}</pre>
        <pre data-testid="failed">{[...editor.failedKeys].join(",")}</pre>
      </>
    );
  }

  function renderBar(
    revision = detail().current as unknown as EstimateRevision,
  ) {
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
            <Bar revision={revision} />
          </NotificationProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  }
  const seed = (entries: Record<string, string>) =>
    act(() => control.editor.setDrafts(entries));
  const drafts = () =>
    JSON.parse(screen.getByTestId("drafts").textContent ?? "{}");
  const sentBody = () => apiPatch.mock.calls[0][1] as Record<string, unknown>;

  it("sends a save that holds only a deletion", async () => {
    apiPatch.mockResolvedValue({ data: detail().current });
    renderBar();
    seed({ "del:11": "1" });

    fireEvent.click(saveButton());

    await waitFor(() => expect(apiPatch).toHaveBeenCalledTimes(1));
    expect(sentBody()).toMatchObject({ delete: [11], update: [], create: [] });
    await waitFor(() => expect(drafts()).toEqual({}));
  });

  it("sends a save that holds only a panel quantity", async () => {
    apiPatch.mockResolvedValue({ data: detail().current });
    renderBar();
    seed({ "panel:1:quantity": "3" });

    fireEvent.click(saveButton());

    await waitFor(() => expect(apiPatch).toHaveBeenCalledTimes(1));
    expect(sentBody()).toMatchObject({ panels: [{ id: 1, quantity: 3 }] });
  });

  it("saves a line marked for deletion even when its quantity draft was left blank", async () => {
    apiPatch.mockResolvedValue({ data: detail().current });
    renderBar();
    seed({ "bom:11:quantity": "", "del:11": "1" });

    fireEvent.click(saveButton());

    await waitFor(() => expect(apiPatch).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("failed").textContent).toBe("");
  });

  it("blocks a bad panel quantity and marks it", async () => {
    renderBar();
    seed({ "panel:1:quantity": "0" });

    fireEvent.click(saveButton());

    expect(apiPatch).not.toHaveBeenCalled();
    expect(screen.getByTestId("failed").textContent).toBe("panel:1:quantity");
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("does not send more than 200 changes and says so", async () => {
    const lines = Array.from({ length: 201 }, (_, n) =>
      line(1000 + n, `L-${n}`, `Line ${n}`, 1, 100, 100),
    );
    const base = detail().current as unknown as EstimateRevision;
    renderBar({
      ...base,
      panels: [{ ...base.panels[0], bomLines: lines }],
    } as EstimateRevision);
    seed(Object.fromEntries(lines.map((entry) => [`del:${entry.id}`, "1"])));

    fireEvent.click(saveButton());

    expect(apiPatch).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("200");
    // The draft is kept so the reader can drop some and save in turns.
    expect(Object.keys(drafts())).toHaveLength(201);
  });

  it("marks the panel the server refused from errors[].field, as production answers", async () => {
    apiPatch.mockRejectedValue({
      isAxiosError: true,
      response: {
        status: 400,
        data: {
          // Production keeps the sentences without a path and puts the path in `errors`.
          message: ["quantity must not be greater than 10000"],
          errors: [
            {
              field: "panels.0.quantity",
              message: "quantity must not be greater than 10000",
            },
          ],
        },
      },
    });
    renderBar();
    seed({ "panel:1:quantity": "3" });

    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(screen.getByTestId("failed").textContent).toBe("panel:1:quantity"),
    );
    expect(drafts()).toEqual({ "panel:1:quantity": "3" });
  });

  it("maps panels.N to the panel that was sent, not to its place in the revision", async () => {
    apiPatch.mockRejectedValue({
      isAxiosError: true,
      response: {
        status: 400,
        data: { errors: [{ field: "panels.0.quantity", message: "bad" }] },
      },
    });
    renderBar();
    // Panel 1 is unchanged, so panel 2 is the first (and only) entry of `panels`.
    seed({ "panel:2:quantity": "3" });

    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(screen.getByTestId("failed").textContent).toBe("panel:2:quantity"),
    );
  });

  it("sends exactly 200 changes", async () => {
    apiPatch.mockResolvedValue({ data: detail().current });
    const lines = Array.from({ length: 200 }, (_, n) =>
      line(1000 + n, `L-${n}`, `Line ${n}`, 1, 100, 100),
    );
    const base = detail().current as unknown as EstimateRevision;
    renderBar({
      ...base,
      panels: [{ ...base.panels[0], bomLines: lines }],
    } as EstimateRevision);
    seed(Object.fromEntries(lines.map((entry) => [`del:${entry.id}`, "1"])));

    fireEvent.click(saveButton());

    await waitFor(() => expect(apiPatch).toHaveBeenCalledTimes(1));
    expect((sentBody().delete as number[]).length).toBe(200);
  });

  it("also tells a 400 that names no cell in words", async () => {
    apiPatch.mockRejectedValue({
      isAxiosError: true,
      response: {
        status: 400,
        data: { errors: [{ field: "delete", message: "bad" }] },
      },
    });
    renderBar();
    seed({ "del:11": "1" });

    fireEvent.click(saveButton());

    await screen.findByText(viEstimate.save.refused);
    expect(screen.getByTestId("failed").textContent).toBe("");
  });

  it("tells the reader about a refusal that names no cell and keeps the draft", async () => {
    apiPatch.mockRejectedValue({
      isAxiosError: true,
      response: {
        status: 404,
        data: { message: "Line not found" },
      },
    });
    renderBar();
    seed({ "del:11": "1" });

    fireEvent.click(saveButton());

    await screen.findByText(viEstimate.save.refused);
    expect(drafts()).toEqual({ "del:11": "1" });
  });

  it("clears only what was sent when more is marked while the save is in flight", async () => {
    let finish: (value: unknown) => void = () => undefined;
    apiPatch.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    renderBar();
    seed({ "del:11": "1" });

    fireEvent.click(saveButton());
    await waitFor(() => expect(apiPatch).toHaveBeenCalledTimes(1));
    seed({ "del:12": "1" });
    await act(async () => finish({ data: detail().current }));

    await waitFor(() => expect(drafts()).toEqual({ "del:12": "1" }));
  });
});
