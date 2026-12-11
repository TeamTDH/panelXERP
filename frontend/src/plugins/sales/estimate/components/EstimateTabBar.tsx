"use client";

import { useTranslations } from "next-intl";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";

import { useAuth } from "@/kernel/core/auth/AuthContext";
import { ConfirmDialog } from "@/kernel/core/components/ui/ConfirmDialog";
import { cn } from "@/kernel/core/lib/cn";
import { Link, useRouter } from "@/kernel/i18n/navigation";

import { ItemPermission } from "@plugins/catalog/item/permissions/item-permission.keys";
import { estimatePageRoutes } from "@plugins/sales/estimate/constants";
import { EstimatePermission } from "@plugins/sales/estimate/permissions/estimate-permission.keys";
import {
  hasStoredDraft,
  removeStoredDraft,
} from "@plugins/sales/estimate/utils/draft-storage";
import {
  addTab,
  getClosingRequest,
  nextAfterClose,
  parseTabs,
  readTabs,
  readTabsRaw,
  removeTab,
  setClosingRequest,
  subscribeTabs,
  writeTabs,
  type EstimateTab,
} from "@plugins/sales/estimate/utils/estimate-tabs";

/** What the page tells the bar about the estimate it shows, for the close question. */
export interface TabCloseInfo {
  estimateId: number;
  /** A Save is mounted, so "Save and close" has something to run. */
  canSave: boolean;
  /** A stored draft still waits for Restore or Discard: there is nothing in the grid to save. */
  pending: boolean;
  /** The draft belongs to an older state of the estimate, which only Discard may take. */
  stale: boolean;
}

/** What the bar may do to the page's draft when the reader closes its tab. */
export interface TabCloseActions {
  save: () => Promise<boolean>;
  discard: () => void;
}

interface EstimateTabBarProps {
  /** The estimate of the page; `null` when the address has no valid id. */
  estimateId: number | null;
  /** Known once the estimate has loaded. */
  code?: string;
  latestRevision?: number;
  /** `ready` once the estimate loaded; `missing` when it cannot be opened. */
  status: "loading" | "missing" | "ready";
  closeInfo: TabCloseInfo | null;
  actionsRef: React.RefObject<TabCloseActions | null>;
}

/** How often the dots look at the stored drafts; typing is stored half a second after it stops. */
const DOT_REFRESH_MS = 1000;

/**
 * The estimates opened in this browser, as a row of tabs above the page. The list is kept per user
 * and survives a reload; closing a tab that still has a draft asks first.
 */
export function EstimateTabBar({
  estimateId,
  code,
  latestRevision,
  status,
  closeInfo,
  actionsRef,
}: EstimateTabBarProps) {
  const t = useTranslations("estimate.tabs");
  const tCommon = useTranslations("common");
  const router = useRouter();
  const { user, can } = useAuth();
  const userId = user?.id;
  const canSeePrices =
    can(ItemPermission.referencePriceRead) || can(EstimatePermission.price);

  // The list lives in storage; the bar re-reads it whenever it is written.
  const rawTabs = useSyncExternalStore(
    subscribeTabs,
    () => readTabsRaw(userId),
    () => null,
  );
  const tabs = useMemo(() => parseTabs(rawTabs), [rawTabs]);
  const [closing, setClosing] = useState<number | null>(getClosingRequest);
  const [saving, setSaving] = useState(false);
  // shortcut: polling, not an event from the storage writer; fine for at most 20 reads a second.
  const [, setTick] = useState(0);

  // Opening an estimate adds its tab (or refreshes its code and latest revision).
  useEffect(() => {
    if (!userId) return;
    if (!estimateId || !code || !latestRevision) return;
    writeTabs(
      userId,
      addTab(readTabs(userId), {
        id: estimateId,
        code,
        revision: latestRevision,
      }),
    );
  }, [userId, estimateId, code, latestRevision]);

  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), DOT_REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  const hasDraft = useCallback(
    (tab: EstimateTab) =>
      hasStoredDraft(
        { userId, estimateId: tab.id, revision: tab.revision },
        canSeePrices,
      ),
    [userId, canSeePrices],
  );

  const settleClosing = (id: number | null) => {
    setClosingRequest(id);
    setClosing(id);
  };

  /** Takes the tab out of the list and leaves its page when it is the one shown. */
  const closeNow = (id: number) => {
    const stored = readTabs(userId);
    const next = nextAfterClose(stored, id);
    const remaining = removeTab(stored, id);
    writeTabs(userId, remaining);
    settleClosing(null);
    if (id === estimateId) {
      router.push(
        next === null
          ? estimatePageRoutes.list
          : estimatePageRoutes.detail(next),
      );
    }
  };

  const askClose = (tab: EstimateTab) => {
    if (!hasDraft(tab)) {
      closeNow(tab.id);
      return;
    }
    // The question needs the page of that estimate (its Save, its draft): go there first.
    settleClosing(tab.id);
    if (tab.id !== estimateId) router.push(estimatePageRoutes.detail(tab.id));
  };

  const closingTab = tabs.items.find((tab) => tab.id === closing);
  const ready =
    closing !== null &&
    closing === estimateId &&
    (status === "missing" ||
      (status === "ready" && closeInfo?.estimateId === closing));
  const savable =
    status === "ready" &&
    !!closeInfo?.canSave &&
    !closeInfo.pending &&
    !closeInfo.stale;

  const discardAndClose = () => {
    if (!closingTab) return;
    actionsRef.current?.discard();
    // A page that cannot open has no draft in memory, only the stored one.
    removeStoredDraft({
      userId,
      estimateId: closingTab.id,
      revision: closingTab.revision,
    });
    closeNow(closingTab.id);
  };

  const saveAndClose = async () => {
    if (!closingTab || !actionsRef.current) return;
    setSaving(true);
    const saved = await actionsRef.current.save();
    setSaving(false);
    // A refused or failed Save keeps the tab and its draft; the Save bar says why.
    if (saved) closeNow(closingTab.id);
    else settleClosing(null);
  };

  return (
    <>
      <nav
        aria-label={t("label")}
        className="mb-3 flex max-w-full items-center gap-1 overflow-x-auto"
      >
        {tabs.items.map((tab) => {
          const active = tab.id === estimateId;
          return (
            <div
              key={tab.id}
              className={cn(
                "flex shrink-0 items-center rounded-md border text-sm",
                active
                  ? "border-brand bg-brand-light font-semibold text-brand"
                  : "border-border-secondary bg-surface-secondary text-text-secondary",
              )}
            >
              <button
                type="button"
                aria-current={active ? "page" : undefined}
                className="flex cursor-pointer items-center gap-1.5 px-3 py-1"
                onClick={() => {
                  if (!active) router.push(estimatePageRoutes.detail(tab.id));
                }}
              >
                {tab.code}
                {hasDraft(tab) ? (
                  <span
                    role="img"
                    aria-label={t("unsaved")}
                    className="inline-block h-2 w-2 rounded-full bg-warning-text"
                  />
                ) : null}
              </button>
              <button
                type="button"
                aria-label={t("close", { code: tab.code })}
                className="cursor-pointer px-2 py-1 hover:text-danger-text"
                onClick={() => askClose(tab)}
              >
                ✕
              </button>
            </div>
          );
        })}
        <Link
          href={estimatePageRoutes.list}
          aria-label={t("list")}
          className="shrink-0 rounded-md border border-border-secondary px-3 py-1 text-sm"
        >
          +
        </Link>
      </nav>

      <ConfirmDialog
        open={ready && !!closingTab}
        variant="default"
        icon="alert"
        title={t("closeTitle", { code: closingTab?.code ?? "" })}
        description={savable ? t("closeDescription") : t("closeDiscardOnly")}
        confirmLabel={savable ? t("saveAndClose") : t("discardAndClose")}
        cancelLabel={tCommon("cancel")}
        pending={saving}
        onCancel={() => settleClosing(null)}
        onConfirm={savable ? () => void saveAndClose() : discardAndClose}
      >
        {savable ? (
          <button
            type="button"
            disabled={saving}
            className="mx-auto mb-3 cursor-pointer rounded-md border border-border-secondary px-3 py-1 text-sm"
            onClick={discardAndClose}
          >
            {t("discardAndClose")}
          </button>
        ) : null}
      </ConfirmDialog>
    </>
  );
}
