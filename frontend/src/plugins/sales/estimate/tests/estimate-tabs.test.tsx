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
import {
  MAX_TABS,
  addTab,
  nextAfterClose,
  parseTabs,
  readTabs,
  removeTab,
  setClosingRequest,
  writeTabs,
} from "@plugins/sales/estimate/utils/estimate-tabs";

const apiGet = vi.hoisted(() => vi.fn());
const apiPost = vi.hoisted(() => vi.fn());
const apiPatch = vi.hoisted(() => vi.fn());
const apiDelete = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());
const granted = vi.hoisted(() => ({ value: new Set<string>() }));
const route = vi.hoisted(() => ({ id: "7" }));
const can = vi.hoisted(() =>
  vi.fn((permission: string) => granted.value.has(permission)),
);

vi.mock("@/kernel/core/api/api", () => ({
  default: { get: apiGet, post: apiPost, patch: apiPatch, delete: apiDelete },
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
  useParams: () => ({ id: route.id }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/kernel/i18n/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  usePathname: () => "/sales/estimates/7",
  Link: ({ children }: { children: React.ReactNode }) => children,
}));

const UPDATED_AT = "2027-01-05T02:00:00.000Z";
const USER = 50;

function detail(id: number) {
  return {
    id,
    code: `DT_2027_000${id}`,
    requestId: 5,
    status: "draft",
    latestRevision: 1,
    total: 1000,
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
    revisions: [{ revision: 1, status: "draft", total: 1000 }],
    current: {
      id: 71,
      estimateId: id,
      revision: 1,
      status: "draft",
      updatedAt: UPDATED_AT,
      total: 1000,
      submittedAt: null,
      panels: [
        {
          id: 1,
          tag: "MSB-01",
          description: null,
          quantity: 1,
          unitCost: 1000,
          total: 1000,
          bomLines: [
            {
              id: 11,
              itemId: 111,
              itemCode: "CB-3X4",
              itemName: "CB-3X4",
              itemBrand: null,
              itemUnit: "Cái",
              quantity: 12,
              unitCost: 1000,
              amount: 12000,
              note: null,
            },
          ],
          costLines: [],
        },
      ],
    },
  };
}

const notFound = {
  isAxiosError: true,
  response: { status: 404, data: { message: "not found" } },
};

/** Estimates 7 and 8 open; any other id is gone. */
function respond() {
  apiGet.mockImplementation((url: string) => {
    const match = /^\/sales\/estimates\/(\d+)$/.exec(url);
    if (!match) return Promise.resolve({ data: null });
    const id = Number(match[1]);
    return id === 7 || id === 8
      ? Promise.resolve({ data: detail(id) })
      : Promise.reject(notFound);
  });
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

/** Renders the page of `route.id`, once the estimate (or its absence) shows. */
async function renderPage(ready: () => Promise<unknown>) {
  const view = render(tree(queryClient()));
  await ready();
  return view;
}

const loaded = () => screen.findByTestId("revision-total");
const missing = () => screen.findByText(viEstimate.detailNotFound);

const tab = (code: string) =>
  screen.getByRole("button", { name: new RegExp(`^${code}`) });
const closeTab = (code: string) =>
  screen.getByRole("button", {
    name: viEstimate.tabs.close.replace("{code}", code),
  });
const dot = () =>
  screen.queryAllByRole("img", { name: viEstimate.tabs.unsaved });
const dialog = () => screen.queryByRole("alertdialog");

const storedTabs = () => readTabs(USER);
const draftOf = (estimateId: number, revision = 1) => ({
  userId: USER,
  estimateId,
  revision,
});
const seedDraft = (estimateId: number, revision = 1, base = UPDATED_AT) =>
  writeStoredDraft(draftOf(estimateId, revision), {
    baseUpdatedAt: base,
    drafts: { "bom:11:quantity": "9" },
  });
const seedTabs = (ids: number[], revision = 1) =>
  writeTabs(USER, {
    items: ids.map((id) => ({ id, code: `DT_2027_000${id}`, revision })),
    current: ids[0] ?? null,
  });

beforeEach(() => {
  vi.clearAllMocks();
  route.id = "7";
  setClosingRequest(null);
  granted.value = new Set([
    EstimatePermission.read,
    EstimatePermission.update,
    EstimatePermission.submit,
    EstimatePermission.create,
    ItemPermission.referencePriceRead,
  ]);
  respond();
});

afterEach(cleanup);

describe("the list of open tabs", () => {
  it("rejects corrupt tab storage", () => {
    const empty = { items: [], current: null };
    expect(parseTabs(null)).toEqual(empty);
    expect(parseTabs("{bad")).toEqual(empty);
    expect(parseTabs("[]")).toEqual(empty);
    expect(parseTabs('{"v":2,"items":[],"current":null}')).toEqual(empty);
    expect(parseTabs('{"v":1,"items":"x","current":null}')).toEqual(empty);

    const parsed = parseTabs(
      JSON.stringify({
        v: 1,
        items: [
          { id: 7, code: "A", revision: 1 },
          { id: 7, code: "again", revision: 1 },
          { id: -3, code: "B", revision: 1 },
          { id: 1.5, code: "C", revision: 1 },
          { id: "9", code: "D", revision: 2 },
          { id: 10, code: "", revision: 1 },
          { id: 11, revision: 1 },
          null,
          { id: 12, code: "E", revision: "x" },
        ],
        current: 99,
      }),
    );
    // Duplicates, bad ids and empty codes go; a current tab that is not in the list is none;
    // an unknown revision becomes 0 (no dot).
    expect(parsed.items.map((item) => item.id)).toEqual([7, 9, 12]);
    expect(parsed.items[2].revision).toBe(0);
    expect(parsed.current).toBeNull();
  });

  it("caps tabs at 20", () => {
    const many = Array.from({ length: 25 }, (_, n) => ({
      id: n + 1,
      code: `T${n + 1}`,
      revision: 1,
    }));
    const parsed = parseTabs(JSON.stringify({ v: 1, items: many, current: 3 }));
    expect(parsed.items).toHaveLength(MAX_TABS);
    expect(parsed.items[0].id).toBe(1);

    // A 21st tab pushes the oldest out and becomes the current one.
    const added = addTab(parsed, { id: 100, code: "NEW", revision: 1 });
    expect(added.items).toHaveLength(MAX_TABS);
    expect(added.items[0].id).toBe(2);
    expect(added.current).toBe(100);
  });

  it("closes to the neighbour, and to nothing for the last tab", () => {
    const state = parseTabs(
      JSON.stringify({
        v: 1,
        items: [1, 2, 3].map((id) => ({ id, code: `T${id}`, revision: 1 })),
        current: 2,
      }),
    );
    expect(nextAfterClose(state, 2)).toBe(3);
    expect(nextAfterClose(state, 3)).toBe(2);
    expect(nextAfterClose(removeTab(removeTab(state, 1), 2), 3)).toBeNull();
  });

  it("adds one tab per estimate", async () => {
    const view = await renderPage(loaded);

    await waitFor(() => expect(storedTabs().items).toHaveLength(1));
    expect(storedTabs().items[0]).toEqual({
      id: 7,
      code: "DT_2027_0007",
      revision: 1,
    });

    // The same estimate again (a refetch, a rerender) is still one tab.
    view.rerender(tree(queryClient()));
    await loaded();
    expect(storedTabs().items).toHaveLength(1);
    expect(
      screen.getAllByRole("button", { name: /^DT_2027_0007/ }),
    ).toHaveLength(1);
  });

  it("keeps tabs after reload", async () => {
    seedTabs([8]);
    const first = await renderPage(loaded);
    await waitFor(() => expect(storedTabs().items).toHaveLength(2));
    first.unmount();

    // A fresh mount (a reload) shows both tabs again, the open estimate last.
    await renderPage(loaded);

    expect(tab("DT_2027_0008")).toBeInTheDocument();
    expect(tab("DT_2027_0007")).toBeInTheDocument();
  });

  it("switches to a tab on click", async () => {
    seedTabs([8]);
    await renderPage(loaded);

    fireEvent.click(tab("DT_2027_0008"));

    expect(push).toHaveBeenCalledWith("/sales/estimates/8");
  });

  it("marks a tab with a draft", async () => {
    seedTabs([8]);
    seedDraft(8);
    await renderPage(loaded);

    await waitFor(() => expect(dot()).toHaveLength(1));
    expect(tab("DT_2027_0008")).toContainElement(dot()[0]);
    expect(tab("DT_2027_0007")).not.toContainElement(dot()[0]);
  });

  it("dot ignores a draft of an older revision", async () => {
    // Tab 8 was last seen at revision 2; its draft belongs to revision 1.
    seedTabs([8], 2);
    seedDraft(8, 1);
    await renderPage(loaded);
    await waitFor(() => expect(storedTabs().items).toHaveLength(2));

    expect(dot()).toHaveLength(0);
    // And closing it does not ask.
    fireEvent.click(closeTab("DT_2027_0008"));
    expect(dialog()).not.toBeInTheDocument();
    expect(storedTabs().items.map((item) => item.id)).toEqual([7]);
  });
});

describe("closing a tab", () => {
  it("closes a clean tab at once", async () => {
    seedTabs([8]);
    await renderPage(loaded);
    await waitFor(() => expect(storedTabs().items).toHaveLength(2));

    fireEvent.click(closeTab("DT_2027_0008"));

    expect(dialog()).not.toBeInTheDocument();
    expect(storedTabs().items.map((item) => item.id)).toEqual([7]);
    // The tab of the page that stays open is not left.
    expect(push).not.toHaveBeenCalled();
  });

  it("last tab goes to the list", async () => {
    await renderPage(loaded);
    await waitFor(() => expect(storedTabs().items).toHaveLength(1));

    fireEvent.click(closeTab("DT_2027_0007"));

    expect(storedTabs().items).toHaveLength(0);
    expect(push).toHaveBeenCalledWith("/sales/estimates");
  });

  it("closing the open tab goes to its neighbour", async () => {
    seedTabs([8]);
    await renderPage(loaded);
    await waitFor(() => expect(storedTabs().items).toHaveLength(2));

    fireEvent.click(closeTab("DT_2027_0007"));

    expect(push).toHaveBeenCalledWith("/sales/estimates/8");
  });

  it("asks before closing a tab with a draft", async () => {
    seedDraft(7);
    await renderPage(loaded);
    fireEvent.click(
      await screen.findByRole("button", { name: viEstimate.draft.restore }),
    );
    await waitFor(() => expect(dot()).toHaveLength(1));

    fireEvent.click(closeTab("DT_2027_0007"));

    // Nothing closed yet: the reader chooses between three ways out.
    expect(dialog()).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: viEstimate.tabs.saveAndClose }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: viEstimate.tabs.discardAndClose }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: viCommon.cancel }),
    ).toBeInTheDocument();
    expect(storedTabs().items).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: viCommon.cancel }));
    expect(dialog()).not.toBeInTheDocument();
    expect(storedTabs().items).toHaveLength(1);
    expect(readStoredDraft(draftOf(7), true)).not.toBeNull();
  });

  it("save and close closes the tab once the save worked", async () => {
    seedDraft(7);
    apiPatch.mockResolvedValue({ data: detail(7).current });
    await renderPage(loaded);
    fireEvent.click(
      await screen.findByRole("button", { name: viEstimate.draft.restore }),
    );
    fireEvent.click(
      await screen.findByRole("button", {
        name: viEstimate.tabs.close.replace("{code}", "DT_2027_0007"),
      }),
    );

    fireEvent.click(
      screen.getByRole("button", { name: viEstimate.tabs.saveAndClose }),
    );

    await waitFor(() => expect(storedTabs().items).toHaveLength(0));
    expect(apiPatch).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith("/sales/estimates");
    expect(readStoredDraft(draftOf(7), true)).toBeNull();
  });

  it("save and close keeps the tab when save fails", async () => {
    seedDraft(7);
    apiPatch.mockRejectedValue({
      isAxiosError: true,
      response: { status: 500, data: { message: "boom" } },
    });
    await renderPage(loaded);
    fireEvent.click(
      await screen.findByRole("button", { name: viEstimate.draft.restore }),
    );
    fireEvent.click(closeTab("DT_2027_0007"));

    fireEvent.click(
      screen.getByRole("button", { name: viEstimate.tabs.saveAndClose }),
    );

    await waitFor(() => expect(apiPatch).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(dialog()).not.toBeInTheDocument());
    // The tab and its draft stay, and the reader is not sent anywhere.
    expect(storedTabs().items).toHaveLength(1);
    expect(readStoredDraft(draftOf(7), true)).not.toBeNull();
    expect(push).not.toHaveBeenCalled();
  });

  it("close and discard drops the draft and the tab", async () => {
    seedDraft(7);
    await renderPage(loaded);
    fireEvent.click(
      await screen.findByRole("button", { name: viEstimate.draft.restore }),
    );
    fireEvent.click(closeTab("DT_2027_0007"));

    fireEvent.click(
      screen.getByRole("button", { name: viEstimate.tabs.discardAndClose }),
    );

    expect(storedTabs().items).toHaveLength(0);
    expect(readStoredDraft(draftOf(7), true)).toBeNull();
    expect(push).toHaveBeenCalledWith("/sales/estimates");
    // The page being left does not write the draft back on its way out.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 700));
    });
    expect(readStoredDraft(draftOf(7), true)).toBeNull();
  });

  it("close with pending restore offers only discard", async () => {
    seedDraft(7);
    await renderPage(loaded);
    await screen.findByRole("button", { name: viEstimate.draft.restore });

    fireEvent.click(closeTab("DT_2027_0007"));

    expect(dialog()).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: viEstimate.tabs.saveAndClose }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: viEstimate.tabs.discardAndClose }),
    ).toBeInTheDocument();
  });

  it("close with stale draft offers only discard", async () => {
    seedDraft(7, 1, "2027-01-01T00:00:00.000Z");
    await renderPage(loaded);
    await screen.findByText(viEstimate.draft.stale);

    fireEvent.click(closeTab("DT_2027_0007"));

    expect(dialog()).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: viEstimate.tabs.saveAndClose }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: viEstimate.tabs.discardAndClose }),
    ).toBeInTheDocument();
  });

  it("close without a registered save offers only discard", async () => {
    // The estimate of this tab cannot be opened, so no Save bar ever mounts.
    route.id = "9";
    seedTabs([9]);
    seedDraft(9);
    await renderPage(missing);

    fireEvent.click(closeTab("DT_2027_0009"));

    expect(dialog()).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: viEstimate.tabs.saveAndClose }),
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: viEstimate.tabs.discardAndClose }),
    );
    expect(storedTabs().items).toHaveLength(0);
    expect(readStoredDraft(draftOf(9), true)).toBeNull();
  });

  it("closes a tab that cannot open", async () => {
    route.id = "9";
    seedTabs([9]);
    await renderPage(missing);

    fireEvent.click(closeTab("DT_2027_0009"));

    expect(dialog()).not.toBeInTheDocument();
    expect(storedTabs().items).toHaveLength(0);
    expect(push).toHaveBeenCalledWith("/sales/estimates");
  });
});
