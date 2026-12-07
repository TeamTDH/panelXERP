"use client";

import { useTranslations } from "next-intl";
import React from "react";

import { DetailSection } from "@/kernel/core/components/ui/DetailSection";

import { useEstimateLayoutPreview } from "@plugins/sales/estimate/hooks/api/useEstimate";
import { PdfPreviewFrame } from "@plugins/sales/quotation/components/PdfPreviewFrame";

import type { EstimatePanel } from "@plugins/sales/estimate/types";

/**
 * Only what the printed layout shows: a change to a cost or an AI flag must not reload the
 * frame, so those are left out and the signature changes exactly when the printout would.
 */
export function layoutSignature(panels: readonly EstimatePanel[]): string {
  return JSON.stringify(
    panels.map((panel) => [
      panel.tag,
      panel.description,
      panel.quantity,
      panel.bomLines.map((line) => [
        line.itemCode,
        line.itemName,
        line.itemBrand,
        line.itemUnit,
        line.quantity,
      ]),
    ]),
  );
}

/**
 * The estimate in the customer quotation layout, marked as a draft and with no price on it,
 * refreshed when the panels or materials change. The backend serves the newest revision.
 */
export function EstimateLayoutPreview({
  estimateId,
  panels,
}: {
  estimateId: number;
  panels: readonly EstimatePanel[];
}) {
  const t = useTranslations("estimate.layoutPreview");
  const { data, isError, isPending, refetch } = useEstimateLayoutPreview(
    estimateId,
    layoutSignature(panels),
  );
  return (
    <DetailSection title={t("title")}>
      <p className="mb-2 text-sm text-text-secondary">{t("hint")}</p>
      <PdfPreviewFrame
        data={data}
        isError={isError}
        isPending={isPending}
        onRetry={() => void refetch()}
        frameTitle={t("frameTitle")}
        errorText={t("error")}
      />
    </DetailSection>
  );
}

export default EstimateLayoutPreview;
