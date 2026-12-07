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
import viQuotation from "@/kernel/langs/vi/quotation.json";

import { QuotationPreviewPanel } from "@plugins/sales/quotation/components/QuotationPreviewPanel";
import { QuotationPermission } from "@plugins/sales/quotation/permissions/quotation-permission.keys";

const apiGet = vi.hoisted(() => vi.fn());
const downloadBlob = vi.hoisted(() => vi.fn());
const granted = vi.hoisted(() => ({ value: new Set<string>() }));
const can = vi.hoisted(() =>
  vi.fn((permission: string) => granted.value.has(permission)),
);

vi.mock("@/kernel/core/api/api", () => ({
  default: { get: apiGet, post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock("@/kernel/core/lib/download-blob", () => ({ downloadBlob }));
vi.mock("@/kernel/core/auth/AuthContext", () => ({
  useAuth: () => ({ can, permissions: [...granted.value], user: { id: 11 } }),
  useOptionalAuth: () => ({ can, permissions: [...granted.value] }),
}));

const PDF_URL = "/sales/quotations/7/preview.pdf";
const XLSX_URL = "/sales/quotations/7/preview.xlsx";

/** A request the test settles by hand, so a slow answer can arrive after a newer one. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const pdfCalls = () => apiGet.mock.calls.filter(([url]) => url === PDF_URL);
const frame = () => screen.getByTitle(viQuotation.preview.frameTitle);

let blobCount = 0;
const createObjectURL = vi.fn(() => `blob:preview-${++blobCount}`);
const revokeObjectURL = vi.fn();

function renderPanel(refreshKey = 0) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const tree = (key: number) => (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider
        locale="vi"
        messages={{ common: viCommon, quotation: viQuotation }}
      >
        <NotificationProvider>
          <QuotationPreviewPanel
            quotationId={7}
            code="03-25102026/BG"
            refreshKey={key}
          />
        </NotificationProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
  const view = render(tree(refreshKey));
  return { ...view, setKey: (key: number) => view.rerender(tree(key)) };
}

beforeEach(() => {
  vi.clearAllMocks();
  blobCount = 0;
  granted.value = new Set([QuotationPermission.export]);
  vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
  apiGet.mockImplementation((url: string) =>
    Promise.resolve({ data: new Blob([url]) }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("QuotationPreviewPanel", () => {
  it("fetches the draft PDF once with the app's api and shows it from a blob URL", async () => {
    renderPanel();

    await waitFor(() =>
      expect(frame()).toHaveAttribute("src", "blob:preview-1"),
    );
    expect(pdfCalls()).toHaveLength(1);
    expect(pdfCalls()[0][1]).toMatchObject({
      responseType: "blob",
      signal: expect.any(AbortSignal),
    });
  });

  it("refetches once when the refresh key changes and revokes the previous URL", async () => {
    const { setKey } = renderPanel(0);
    await waitFor(() =>
      expect(frame()).toHaveAttribute("src", "blob:preview-1"),
    );

    setKey(1);

    await waitFor(() =>
      expect(frame()).toHaveAttribute("src", "blob:preview-2"),
    );
    expect(pdfCalls()).toHaveLength(2);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:preview-1");
    expect(revokeObjectURL).not.toHaveBeenCalledWith("blob:preview-2");
  });

  it("aborts the request of the old key when the key changes", async () => {
    const first = deferred<{ data: Blob }>();
    apiGet.mockImplementationOnce(() => first.promise);
    const { setKey } = renderPanel(0);
    await waitFor(() => expect(pdfCalls()).toHaveLength(1));
    const { signal } = pdfCalls()[0][1] as { signal: AbortSignal };
    expect(signal.aborted).toBe(false);

    setKey(1);

    await waitFor(() => expect(signal.aborted).toBe(true));
  });

  it("does not refetch when it re-renders with the same key", async () => {
    const { setKey } = renderPanel(0);
    await waitFor(() => expect(frame()).toBeInTheDocument());

    setKey(0);
    setKey(0);

    expect(pdfCalls()).toHaveLength(1);
  });

  it("ignores an older answer that arrives after a newer one", async () => {
    const first = deferred<{ data: Blob }>();
    const second = deferred<{ data: Blob }>();
    apiGet
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => second.promise);
    const { setKey } = renderPanel(0);
    await waitFor(() => expect(pdfCalls()).toHaveLength(1));

    setKey(1);
    await waitFor(() => expect(pdfCalls()).toHaveLength(2));
    await act(async () => second.resolve({ data: new Blob(["new"]) }));
    await waitFor(() =>
      expect(frame()).toHaveAttribute("src", "blob:preview-1"),
    );
    await act(async () => first.resolve({ data: new Blob(["old"]) }));

    // Only the newer answer was ever turned into a URL, and it is still the one shown.
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(frame()).toHaveAttribute("src", "blob:preview-1");
  });

  it("revokes the URL when the panel goes away", async () => {
    const { unmount } = renderPanel();
    await waitFor(() =>
      expect(frame()).toHaveAttribute("src", "blob:preview-1"),
    );

    unmount();

    expect(revokeObjectURL).toHaveBeenCalledWith("blob:preview-1");
  });

  it("shows an error with a retry, not a blank frame, when the preview fails", async () => {
    apiGet.mockRejectedValueOnce(new Error("boom"));
    renderPanel();

    expect(
      await screen.findByText(viQuotation.preview.error),
    ).toBeInTheDocument();
    expect(screen.queryByTitle(viQuotation.preview.frameTitle)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: viCommon.retry }));

    await waitFor(() =>
      expect(frame()).toHaveAttribute("src", "blob:preview-1"),
    );
    expect(pdfCalls()).toHaveLength(2);
  });

  it("sends no request and renders nothing without quotation:export", () => {
    granted.value = new Set([QuotationPermission.read]);
    const { container } = renderPanel();

    expect(apiGet).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });

  it("downloads the draft sheet on demand", async () => {
    renderPanel();
    await waitFor(() => expect(frame()).toBeInTheDocument());

    fireEvent.click(
      screen.getByRole("button", { name: viQuotation.preview.downloadXlsx }),
    );

    await waitFor(() => expect(downloadBlob).toHaveBeenCalledTimes(1));
    expect(apiGet).toHaveBeenCalledWith(XLSX_URL, expect.anything());
    expect(downloadBlob).toHaveBeenCalledWith(
      expect.any(Blob),
      "03-25102026-BG-preview.xlsx",
    );
  });
});
