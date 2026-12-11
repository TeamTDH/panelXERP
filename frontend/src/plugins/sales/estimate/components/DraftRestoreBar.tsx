"use client";

import { useTranslations } from "next-intl";
import React from "react";

import { formatIsoDateTime } from "@/kernel/core/lib/formatters";

import type { PendingRestore } from "@plugins/sales/estimate/hooks/useEstimateEditor";

interface DraftRestoreBarProps {
  pending: PendingRestore;
  onRestore: () => void;
  onDiscard: () => void;
}

/**
 * Tells the reader a draft from an earlier visit is stored and lets them choose. Nothing is put
 * on the grid until Restore; a draft that cannot be saved safely (the estimate changed, or it
 * can no longer be edited) can only be discarded, and says why.
 */
export function DraftRestoreBar({
  pending,
  onRestore,
  onDiscard,
}: DraftRestoreBarProps) {
  const t = useTranslations("estimate.draft");
  // Why Restore is missing: the estimate changed, or it can no longer be edited.
  let reason: string | null = null;
  if (pending.stale) reason = t("stale");
  else if (!pending.canRestore) reason = t("readOnly");

  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 rounded-lg border border-warning-border bg-warning-bg px-3 py-2 text-sm text-warning-text"
    >
      <span className="font-semibold">
        {t("found", {
          time: formatIsoDateTime(new Date(pending.savedAt).toISOString()),
        })}
      </span>
      {reason ? <span>{reason}</span> : null}
      <div className="ml-auto flex items-center gap-2">
        {pending.canRestore ? (
          <button
            type="button"
            className="cursor-pointer rounded-md bg-brand px-4 py-1 font-semibold text-white"
            onClick={onRestore}
          >
            {t("restore")}
          </button>
        ) : null}
        <button
          type="button"
          className="cursor-pointer rounded-md border border-border-secondary px-3 py-1"
          onClick={onDiscard}
        >
          {t("discard")}
        </button>
      </div>
    </div>
  );
}
