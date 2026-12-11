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
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NotificationProvider } from "@/kernel/core/contexts/NotificationContext";
import viCommon from "@/kernel/langs/vi/common.json";
import viEstimate from "@/kernel/langs/vi/estimate.json";
import viModal from "@/kernel/langs/vi/modal.json";
import viStatus from "@/kernel/langs/vi/status.json";

import { ItemPermission } from "@plugins/catalog/item/permissions/item-permission.keys";
import { EstimateDetailPage } from "@plugins/sales/estimate/components/EstimateDetailPage";
import { EstimatePermission } from "@plugins/sales/estimate/permissions/estimate-permission.keys";
import {
  readStoredDraft,
  writeStoredDraft,
} from "@plugins/sales/estimate/utils/draft-storage";

const apiGet = vi.hoisted(() => vi.fn());
const apiPost = vi.hoisted(() => vi.fn());
const apiPatch = vi.hoisted(() => vi.fn());
const apiDelete = vi.hoisted(() => vi.fn());
const granted = vi.hoisted(() => ({ value: new Set<string>() }));
const actorUser = vi.hoisted(() => ({
  value: { id: 50, role: "director" } as { id?: number; role: string },
}));
const route = vi.hoisted(() => ({ id: "7" }));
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
  useParams: () => ({ id: route.id }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/kernel/i18n/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/sales/estimates/7",
  Link: ({ children }: { children: React.ReactNode }) => children,
}));

const UPDATED_AT = "2027-01-05T02:00:00.000Z";

function line(id: number, itemCode: string, quantity: number) {
  return {
    id,
    itemId: id + 100,
    itemCode,
    itemName: itemCode,
    itemBrand: null,
    itemUnit: "Cái",
    quantity,
    unitCost: 1000,
    amount: 1000 * quantity,
    note: null,
  };
}

interface DetailOptions {
  id?: number;
  status?: "draft" | "submitted" | "superseded";
  latestRevision?: number;
  revision?: number;
  requestStatus?: string;
}

function detail(options: DetailOptions = {}) {
  const {
    id = 7,
    status = "draft",
    latestRevision = 1,
    revision = 1,
    requestStatus = "estimating",
  } = options;
  const headerStatus = status === "superseded" ? "submitted" : status;
  return {
    id,
    code: `DT_2027_000${id}`,
    requestId: 5,
    status: headerStatus,
    latestRevision,
    total: 1000,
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
      total: 1000,
    })),
    current: {
      id: 70 + revision,
      estimateId: id,
      revision,
      status,
      updatedAt: UPDATED_AT,
      total: 1000,
      submittedAt: status === "draft" ? null : "2027-01-05T03:00:00.000Z",
      panels: [
        {
          id: 1,
          tag: "MSB-01",
          description: null,
          quantity: 1,
          unitCost: 1000,
          total: 1000,
          bomLines: [line(11, "CB-3X4", 12)],
          costLines: [],
        },
      ],
    },
  };
}

/** Answers `GET /sales/estimates/<id>` for any id and revision with the given fixtures. */
function respond(pick: (id: number, revision?: number) => object) {
  apiGet.mockImplementation(
    (url: string, config?: { params?: { revision?: number } }) => {
      const match = /^\/sales\/estimates\/(\d+)$/.exec(url);
      if (!match) return Promise.resolve({ data: null });
      return Promise.resolve({
        data: pick(Number(match[1]), config?.params?.revision),
      });
    },
  );
}

const queryClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } });

function tree(client: QueryClient) {
  return (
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
        <NotificationProvider>
          <EstimateDetailPage />
        </NotificationProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

async function renderPage() {
  const client = queryClient();
  const view = render(tree(client));
  await screen.findByTestId("revision-total");
  return { ...view, client };
}

const ENGINEER = [
  EstimatePermission.read,
  EstimatePermission.update,
  EstimatePermission.submit,
  EstimatePermission.create,
  ItemPermission.referencePriceRead,
];

const key = (revision = 1, estimateId = 7, userId = 50) => ({
  userId,
  estimateId,
  revision,
});

function seed(
  parts = key(),
  drafts = { "bom:11:quantity": "9" },
  base = UPDATED_AT,
) {
  writeStoredDraft(parts, { baseUpdatedAt: base, drafts });
}

const quantityInput = () =>
  screen.getByLabelText("Số lượng CB-3X4") as HTMLInputElement;
const barText = () => screen.queryByText(/Có nháp chưa lưu từ/);
const restoreButton = () =>
  screen.queryByRole("button", { name: viEstimate.draft.restore });
const discardButton = () =>
  screen.queryByRole("button", { name: viEstimate.draft.discard });
const submitButton = () =>
  screen.getByRole("button", { name: viEstimate.submit });

/** Longer than the 500 ms the autosave waits. */
const pause = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 700));
  });

beforeEach(() => {
  vi.clearAllMocks();
  route.id = "7";
  actorUser.value = { id: 50, role: "director" };
  granted.value = new Set(ENGINEER);
  respond((id, revision) => detail({ id, revision: revision ?? 1 }));
});

afterEach(cleanup);

describe("the restore bar", () => {
  it("asks before restoring", async () => {
    seed();
    await renderPage();

    expect(await screen.findByText(/Có nháp chưa lưu từ/)).toBeInTheDocument();
    // Nothing of the draft is on the grid until the reader says so.
    expect(quantityInput().value).not.toBe("9");
    expect(readStoredDraft(key(), true)).not.toBeNull();

    fireEvent.click(restoreButton() as HTMLElement);

    expect(quantityInput().value).toBe("9");
    expect(barText()).not.toBeInTheDocument();
  });

  it("stale draft offers only discard", async () => {
    seed(key(), { "bom:11:quantity": "9" }, "2027-01-01T00:00:00.000Z");
    await renderPage();

    await screen.findByText(/Có nháp chưa lưu từ/);
    expect(screen.getByText(viEstimate.draft.stale)).toBeInTheDocument();
    expect(restoreButton()).not.toBeInTheDocument();

    fireEvent.click(discardButton() as HTMLElement);

    expect(barText()).not.toBeInTheDocument();
    expect(readStoredDraft(key(), true)).toBeNull();
    expect(quantityInput().value).not.toBe("9");
  });

  it("read-only revision offers only discard", async () => {
    granted.value = new Set([
      EstimatePermission.read,
      ItemPermission.referencePriceRead,
    ]);
    respond((id) =>
      detail({ id, status: "submitted", requestStatus: "estimated" }),
    );
    seed();
    await renderPage();

    await screen.findByText(/Có nháp chưa lưu từ/);
    expect(screen.getByText(viEstimate.draft.readOnly)).toBeInTheDocument();
    expect(restoreButton()).not.toBeInTheDocument();
    expect(discardButton()).toBeInTheDocument();
  });

  it("reload keeps the stored draft until a choice", async () => {
    seed();
    const first = await renderPage();
    await screen.findByText(/Có nháp chưa lưu từ/);
    await pause();
    first.unmount();

    await renderPage();

    expect(await screen.findByText(/Có nháp chưa lưu từ/)).toBeInTheDocument();
    expect(readStoredDraft(key(), true)?.drafts).toEqual({
      "bom:11:quantity": "9",
    });
  });

  it("typing while restore is pending keeps the stored draft and the bar", async () => {
    seed();
    await renderPage();
    await screen.findByText(/Có nháp chưa lưu từ/);

    fireEvent.change(quantityInput(), { target: { value: "3" } });
    await pause();

    expect(barText()).toBeInTheDocument();
    expect(readStoredDraft(key(), true)?.drafts).toEqual({
      "bom:11:quantity": "9",
    });

    // Restoring keeps what was typed meanwhile.
    fireEvent.click(restoreButton() as HTMLElement);
    expect(quantityInput().value).toBe("3");
  });

  it("restore then save removes the stored key", async () => {
    seed();
    await renderPage();
    await screen.findByText(/Có nháp chưa lưu từ/);
    fireEvent.click(restoreButton() as HTMLElement);
    apiPatch.mockResolvedValue({ data: detail().current });

    fireEvent.click(screen.getByRole("button", { name: "Lưu" }));

    await waitFor(() => expect(apiPatch).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(readStoredDraft(key(), true)).toBeNull());
    await pause();
    expect(readStoredDraft(key(), true)).toBeNull();
  });

  it("does not carry a draft to another estimate", async () => {
    seed(key(1, 8));
    seed(key(1, 7, 99));
    await renderPage();

    // Another estimate's and another user's drafts are not this reader's to restore.
    await pause();
    expect(barText()).not.toBeInTheDocument();
  });

  it("does not carry a draft to another revision", async () => {
    // Revision #1 has a draft; the reader opens the new latest revision #2.
    seed(key(1));
    respond((id, revision) =>
      detail({ id, latestRevision: 2, revision: revision ?? 2 }),
    );
    await renderPage();

    await pause();
    expect(barText()).not.toBeInTheDocument();
  });

  it("pinning keeps the submit block", async () => {
    seed(key(2));
    respond((id, revision) =>
      detail({
        id,
        latestRevision: 2,
        revision: revision ?? 2,
        status: revision === 1 ? "superseded" : "draft",
      }),
    );
    await renderPage();
    await screen.findByText(/Có nháp chưa lưu từ/);
    expect(submitButton()).toBeDisabled();

    // Look at the old revision, then come back: the latest revision's draft is still waiting.
    fireEvent.click(screen.getByRole("tab", { name: /^#1/ }));
    await waitFor(() =>
      expect(screen.getByText(viEstimate.olderRevision)).toBeInTheDocument(),
    );
    expect(barText()).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /^#2/ }));

    expect(await screen.findByText(/Có nháp chưa lưu từ/)).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
    expect(readStoredDraft(key(2), true)).not.toBeNull();
  });

  it("user id arriving late rebuilds the bar", async () => {
    seed();
    actorUser.value = { role: "director" };
    const { rerender, client } = await renderPage();
    await pause();
    expect(barText()).not.toBeInTheDocument();

    actorUser.value = { id: 50, role: "director" };
    rerender(tree(client));

    expect(await screen.findByText(/Có nháp chưa lưu từ/)).toBeInTheDocument();
  });
});
