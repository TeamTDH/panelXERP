"use client";

import { useTranslations } from "next-intl";
import React from "react";

import { useAuth } from "@/kernel/core/auth/AuthContext";
import { Button } from "@/kernel/core/components/ui/Button";
import { DetailSection } from "@/kernel/core/components/ui/DetailSection";

import { PdfPreviewFrame } from "@plugins/sales/quotation/components/PdfPreviewFrame";
import {
  useDownloadQuotationPreview,
  useQuotationPreview,
} from "@plugins/sales/quotation/hooks/api/useQuotation";
import { QuotationPermission } from "@plugins/sales/quotation/permissions/quotation-permission.keys";

export interface QuotationPreviewPanelProps {
  quotationId: number;
  code: string;
  /** Changes after each successful save; a new value fetches the saved draft again. */
  refreshKey: number;
}

/** The saved draft in the customer layout, marked as a draft, for whoever may export. */
export function QuotationPreviewPanel({
  quotationId,
  code,
  refreshKey,
}: QuotationPreviewPanelProps) {
  const t = useTranslations("quotation.preview");
  const { can } = useAuth();
  const allowed = can(QuotationPermission.export);
  const { data, isError, isPending, refetch } = useQuotationPreview(
    quotationId,
    refreshKey,
    allowed,
  );
  const download = useDownloadQuotationPreview(quotationId, code);

  if (!allowed) return null;

  return (
    <DetailSection
      title={t("title")}
      action={
        <Button
          variant="secondary"
          onClick={() => download.mutate()}
          disabled={download.isPending}
        >
          {t("downloadXlsx")}
        </Button>
      }
    >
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

export default QuotationPreviewPanel;
