import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  NotificationProvider,
  useNotification,
} from "@/kernel/core/contexts/NotificationContext";
import viCommon from "@/kernel/langs/vi/common.json";
import viEstimate from "@/kernel/langs/vi/estimate.json";
import viModal from "@/kernel/langs/vi/modal.json";
import viStatus from "@/kernel/langs/vi/status.json";

import { estimateQueryKeys } from "@plugins/sales/estimate/constants";
import { useEstimateEdits } from "@plugins/sales/estimate/hooks/api/useEstimate";
import {
  CELL_COLOR_CLASS,
  CELL_COLOR_KEYS,
  CELL_COLOR_LABEL,
  patchCellColors,
} from "@plugins/sales/estimate/utils/cell-colors";

import type {
  EstimateDetail,
  EstimateRevision,
} from "@plugins/sales/estimate/types";

const apiGet = vi.hoisted(() => vi.fn());
const apiPatch = vi.hoisted(() => vi.fn());

vi.mock("@/kernel/core/api/api", () => ({
  default: {
    get: apiGet,
    post: vi.fn(),
    patch: apiPatch,
    delete: vi.fn(),
  },
}));

const line = (id: number, quantity: number, colors = {}) => ({
  id,
  itemId: 500 + id,
  itemCode: `VT-${id}`,
  itemName: `Item ${id}`,
  itemBrand: null,
  itemUnit: "Cái",
  quantity,
  note: null,
  cellColors: colors,
});

const revision = (lines: Array<ReturnType<typeof line>>): EstimateRevision =>
  ({
    id: 70,
    revision: 1,
    status: "draft",
    total: 100,
    updatedAt: "2027-01-05T02:00:00.000Z",
    panels: [
      { id: 1, tag: "P-1", quantity: 1, bomLines: lines, costLines: [] },
    ],
  }) as unknown as EstimateRevision;

const detailOf = (current: EstimateRevision): EstimateDetail =>
  ({ id: 7, total: 100, current, revisions: [] }) as unknown as EstimateDetail;

let client: QueryClient;
const key = estimateQueryKeys.detail(7);

function renderEdits(revisionKey?: number) {
  const wrapper = ({ children }: { children: React.ReactNode }) => (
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
        <NotificationProvider>{children}</NotificationProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
  return renderHook(
    () => ({
      edits: useEstimateEdits(7, revisionKey),
      toasts: useNotification().toasts,
    }),
    { wrapper },
  );
}

const cached = () => client.getQueryData<EstimateDetail>(key)?.current;

beforeEach(() => {
  vi.clearAllMocks();
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  client.setQueryData(key, detailOf(revision([line(1, 2), line(2, 3)])));
});

afterEach(cleanup);

describe("cell color palette", () => {
  it("names a class and a label for every color", () => {
    expect([...CELL_COLOR_KEYS]).toEqual([
      "yellow",
      "green",
      "blue",
      "red",
      "orange",
      "gray",
    ]);
    for (const color of CELL_COLOR_KEYS) {
      expect(CELL_COLOR_CLASS[color]).toMatch(/^bg-/);
      expect(CELL_COLOR_LABEL[color]).toBe(`bom.color.${color}`);
    }
  });
});

describe("patchCellColors", () => {
  it("copies only the colors of the lines the cache already has", () => {
    const stale = revision([line(1, 2), line(2, 3)]);
    // The server's answer: another quantity for line 1 and a line the cache never saw.
    const answer = revision([
      line(1, 99, { note: "yellow" }),
      line(2, 3),
      line(77, 5, { note: "red" }),
    ]);

    const next = patchCellColors(stale, answer);

    expect(next.panels[0].bomLines.map((entry) => entry.id)).toEqual([1, 2]);
    expect(next.panels[0].bomLines[0].cellColors).toEqual({ note: "yellow" });
    expect(next.panels[0].bomLines[0].quantity).toBe(2);
    expect(next.total).toBe(100);
    // The cached object is not changed in place.
    expect(stale.panels[0].bomLines[0].cellColors).toEqual({});
  });
});

describe("useEstimateEdits.saveCellColors", () => {
  it("patches the colors in the cache and nothing else, and refetches nothing", async () => {
    apiPatch.mockResolvedValue({
      data: revision([
        line(1, 99, { note: "yellow" }),
        line(2, 3),
        line(77, 5),
      ]),
    });
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const { result } = renderEdits();

    await act(async () => {
      await result.current.edits.saveCellColors.mutateAsync({
        changes: [{ lineId: 1, column: "note", color: "yellow" }],
      });
    });

    expect(apiPatch).toHaveBeenCalledWith(
      "/sales/estimates/7/bom-lines/colors",
      { changes: [{ lineId: 1, column: "note", color: "yellow" }] },
    );
    const lines = cached()?.panels[0].bomLines ?? [];
    expect(lines.map((entry) => entry.id)).toEqual([1, 2]);
    expect(lines[0].cellColors).toEqual({ note: "yellow" });
    // The saved quantity of the cache stays: the answer's 99 is not laid over a draft's base.
    expect(lines[0].quantity).toBe(2);
    expect(invalidate).not.toHaveBeenCalled();
    expect(apiGet).not.toHaveBeenCalled();
  });

  it("keeps the old color when the server refuses", async () => {
    client.setQueryData(
      key,
      detailOf(revision([line(1, 2, { note: "red" }), line(2, 3)])),
    );
    apiPatch.mockRejectedValue(new Error("refused"));
    const { result } = renderEdits();

    await act(async () => {
      await result.current.edits.saveCellColors
        .mutateAsync({
          changes: [{ lineId: 1, column: "note", color: "blue" }],
        })
        .catch(() => undefined);
    });

    await waitFor(() =>
      expect(result.current.edits.saveCellColors.isError).toBe(true),
    );
    expect(cached()?.panels[0].bomLines[0].cellColors).toEqual({ note: "red" });
    // The refusal reaches the reader as one error toast (the wording is the mutation feedback's, not asserted here).
    expect(result.current.toasts).toHaveLength(1);
  });

  it("patches the revision the page shows when it is not the latest", async () => {
    const olderKey = estimateQueryKeys.detail(7, 3);
    client.setQueryData(olderKey, detailOf(revision([line(1, 2), line(2, 3)])));
    apiPatch.mockResolvedValue({
      data: revision([line(1, 2, { note: "green" }), line(2, 3)]),
    });
    const { result } = renderEdits(3);

    await act(async () => {
      await result.current.edits.saveCellColors.mutateAsync({
        changes: [{ lineId: 1, column: "note", color: "green" }],
      });
    });

    expect(
      client.getQueryData<EstimateDetail>(olderKey)?.current.panels[0]
        .bomLines[0].cellColors,
    ).toEqual({ note: "green" });
    // The latest revision's cache was not the one written.
    expect(cached()?.panels[0].bomLines[0].cellColors).toEqual({});
  });

  it("clears the colors of a line the answer carries none for", async () => {
    client.setQueryData(
      key,
      detailOf(revision([line(1, 2, { note: "red" }), line(2, 3)])),
    );
    const bare = revision([line(1, 2), line(2, 3)]);
    delete (bare.panels[0].bomLines[0] as { cellColors?: unknown }).cellColors;
    apiPatch.mockResolvedValue({ data: bare });
    const { result } = renderEdits();

    await act(async () => {
      await result.current.edits.saveCellColors.mutateAsync({
        changes: [{ lineId: 1, column: "note", color: null }],
      });
    });

    expect(cached()?.panels[0].bomLines[0].cellColors).toEqual({});
  });
});
