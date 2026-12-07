"use client";

import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { DEFAULT_LIST_STALE_MS } from "@/kernel/core/constants/list-ui";
import { useMutationFeedback } from "@/kernel/core/hooks/useMutationFeedback";
import { useToastMutationFeedback } from "@/kernel/core/hooks/useToastMutationFeedback";
import { downloadBlob } from "@/kernel/core/lib/download-blob";

import { quotationQueryKeys } from "@plugins/sales/quotation/constants";
import {
  createQuotation,
  fetchQuotationPreview,
  getQuotation,
  getQuotations,
  updateQuotationPricing,
} from "@plugins/sales/quotation/services/quotation.service";
import { resolveQuotationToastKey } from "@plugins/sales/quotation/utils/map-quotation-api-errors";

import type {
  CreateQuotationDto,
  QuotationDetail,
  QuotationListParams,
  UpdateQuotationPricingDto,
} from "@plugins/sales/quotation/types";

/**
 * The saved draft as a PDF blob. A new `refreshKey` is a new query, so the request of the old
 * key is cancelled and its answer is never shown; the previous file stays on screen meanwhile.
 */
export function useQuotationPreview(
  id: number,
  refreshKey: number,
  enabled: boolean,
) {
  return useQuery({
    queryKey: quotationQueryKeys.preview(id, refreshKey),
    queryFn: ({ signal }) => fetchQuotationPreview(id, "pdf", signal),
    enabled,
    placeholderData: keepPreviousData,
    // A draft changes with every save: never reuse it, and do not keep old blobs around.
    staleTime: 0,
    gcTime: 0,
    // The only refetch is the one a save asks for; a refocus would reload the frame and lose its scroll.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

/** Downloads the draft-marked sheet; the name is the quotation code made file-safe. */
export function useDownloadQuotationPreview(id: number, code: string) {
  const { feedback } = useQuotationToast();
  return useMutationFeedback({
    mutationFn: async () => {
      const blob = await fetchQuotationPreview(id, "xlsx");
      downloadBlob(
        blob,
        `${code.replace(/[^A-Za-z0-9-]+/g, "-")}-preview.xlsx`,
      );
    },
    ...feedback,
  });
}

export function useQuotationList(params: QuotationListParams = {}) {
  return useQuery({
    queryKey: quotationQueryKeys.list(params as Record<string, unknown>),
    queryFn: () => getQuotations(params),
    staleTime: DEFAULT_LIST_STALE_MS,
  });
}

/** The quotation of one request, or none; read by the request's own page. */
export function useQuotationOfRequest(requestId: number, enabled = true) {
  return useQuery({
    queryKey: quotationQueryKeys.ofRequest(requestId),
    queryFn: async () =>
      (await getQuotations({ requestId, limit: 1 })).data[0] ?? null,
    enabled: enabled && requestId > 0,
    staleTime: DEFAULT_LIST_STALE_MS,
  });
}

/** One quotation with the version asked for (the latest when omitted). */
export function useQuotation(id?: number | null, ver?: number) {
  return useQuery({
    queryKey: quotationQueryKeys.detail(id ?? 0, ver),
    queryFn: () => getQuotation(id as number, ver),
    enabled: Boolean(id),
    staleTime: 0,
  });
}

/** Feedback every quotation mutation shares: the toast namespace and the refusal wording table. */
export function useQuotationToast() {
  const t = useTranslations("quotation.toast");
  const feedback = useToastMutationFeedback("quotation.toast");
  return {
    t,
    feedback: {
      ...feedback,
      resolveErrorMessage: (error: unknown) => {
        const resolved = feedback.resolveErrorMessage?.(error);
        if (resolved) return resolved;
        const toastKey = resolveQuotationToastKey(error);
        return toastKey ? t(toastKey) : undefined;
      },
    },
  };
}

export function useCreateQuotation() {
  const { t, feedback } = useQuotationToast();
  const qc = useQueryClient();
  return useMutationFeedback({
    mutationFn: (data: CreateQuotationDto) => createQuotation(data),
    successMessage: t("createSuccess"),
    ...feedback,
    // The request keeps its status; approval moves it on later.
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: quotationQueryKeys.all });
    },
  });
}

/**
 * Saves margins, discount and VAT of the draft version. The answer is the whole quotation as
 * the server now computes it; it replaces the cached one at once, so the totals on screen are
 * the stored ones.
 */
export function useUpdateQuotationPricing(id: number, ver?: number) {
  const { t, feedback } = useQuotationToast();
  const qc = useQueryClient();
  return useMutationFeedback({
    mutationFn: (data: UpdateQuotationPricingDto) =>
      updateQuotationPricing(id, data),
    successMessage: t("saveSuccess"),
    ...feedback,
    onSuccess: (detail: QuotationDetail) => {
      qc.setQueryData(quotationQueryKeys.detail(id, ver), detail);
      qc.invalidateQueries({ queryKey: [...quotationQueryKeys.all, "list"] });
    },
  });
}
