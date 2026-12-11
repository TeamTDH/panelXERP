"use client";

import { useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { useTranslations } from "next-intl";
import React, { useEffect, useRef, useState } from "react";

import { useNotification } from "@/kernel/core/contexts/NotificationContext";

import {
  refusalPaths,
  useLeaveGuard,
  useUndoKeys,
} from "@plugins/sales/estimate/components/BomSaveBar";
import {
  ESTIMATE_COST_AMOUNT_MAX,
  ESTIMATE_UNIT_COST_MAX,
  estimateQueryKeys,
} from "@plugins/sales/estimate/constants";
import {
  parseDraft,
  type Drafts,
} from "@plugins/sales/estimate/utils/estimate-drafts";

import type { EstimateEditor } from "@plugins/sales/estimate/hooks/useEstimateEditor";
import type { EstimateRevision } from "@plugins/sales/estimate/types";

/** The server's cap on the unit costs and cost line amounts of one pricing save, together. */
export const UNIT_COST_SAVE_MAX = 1000;

/** What this Save carries: the unit cost of a BOM line and the amount of a cost line. */
const PRICING_KEY = /^(bom:\d+:unitCost|cost:\d+:amount)$/;
export const isPricingKey = (key: string) => PRICING_KEY.test(key);

/**
 * The costs and amounts typed for the lines the revision still has. One equal to the saved value
 * is not sent; a unit cost that is no price (negative, over the cap, more than two decimals) and
 * an amount that is not whole VND within the cap are invalid.
 */
export function toPricingPayload(drafts: Drafts, revision: EstimateRevision) {
  const items: Array<{ lineId: number; unitCost: number }> = [];
  const costLines: Array<{ lineId: number; amount: number }> = [];
  const itemKeys: string[] = [];
  const costKeys: string[] = [];
  const invalidKeys: string[] = [];
  for (const panel of revision.panels) {
    for (const line of panel.bomLines) {
      const key = `bom:${line.id}:unitCost`;
      const raw = drafts[key];
      if (raw === undefined) continue;
      const value = parseDraft(raw, { positive: false });
      if (
        value === null ||
        value > ESTIMATE_UNIT_COST_MAX ||
        Number(value.toFixed(2)) !== value
      ) {
        invalidKeys.push(key);
      } else if (value !== (line.unitCost ?? 0)) {
        items.push({ lineId: line.id, unitCost: value });
        itemKeys.push(key);
      }
    }
    for (const line of panel.costLines ?? []) {
      const key = `cost:${line.id}:amount`;
      const raw = drafts[key];
      if (raw === undefined) continue;
      const value = parseDraft(raw, { positive: false, integer: true });
      if (value === null || value > ESTIMATE_COST_AMOUNT_MAX) {
        invalidKeys.push(key);
      } else if (value !== line.amount) {
        costLines.push({ lineId: line.id, amount: value });
        costKeys.push(key);
      }
    }
  }
  // `itemKeys[i]` and `costKeys[i]` are the draft keys behind `items[i]` and `costLines[i]`: a
  // 400 names a cell by its index in its own list.
  return { items, costLines, itemKeys, costKeys, invalidKeys };
}

interface PricingSaveBarProps {
  editor: EstimateEditor;
  revision: EstimateRevision;
  estimateId: number;
}

/** The Save of the unit costs and cost line amounts sales typed: one request, or none. */
export function PricingSaveBar({
  editor,
  revision,
  estimateId,
}: PricingSaveBarProps) {
  const t = useTranslations("estimate.save");
  const qc = useQueryClient();
  const { showError } = useNotification();
  const [invalid, setInvalid] = useState(false);
  const [tooMany, setTooMany] = useState(false);
  const [refused, setRefused] = useState(false);
  const { drafts, edits, canUndo, canRedo, undo, redo } = editor;
  const saving = edits.saveUnitCosts.isPending;
  const pricingKeys = Object.keys(drafts).filter(isPricingKey);
  const dirty = pricingKeys.length > 0;
  // The pending flag lags one render behind a fast second click; the ref closes that gap.
  const sending = useRef(false);

  useLeaveGuard(dirty);
  useUndoKeys(undo, redo);

  // The bar leaves when pricing ends (priced, superseded, another revision): costs typed for it
  // are dropped with it, or they would keep the complete-pricing button locked with nothing to save them.
  const leaving = useRef({ pricingKeys, discard: editor.discardDrafts });
  useEffect(() => {
    leaving.current = { pricingKeys, discard: editor.discardDrafts };
  });
  useEffect(
    () => () => {
      const { pricingKeys: pending, discard } = leaving.current;
      if (pending.length > 0) discard(pending);
    },
    [],
  );

  // A draft whose line is no longer in the revision (deleted elsewhere, refetched away) can never
  // be saved, yet the complete-pricing button stays locked while any draft exists: drop it.
  useEffect(() => {
    const present = new Set<string>();
    for (const panel of revision.panels) {
      for (const line of panel.bomLines) present.add(`bom:${line.id}:unitCost`);
      for (const line of panel.costLines ?? []) {
        present.add(`cost:${line.id}:amount`);
      }
    }
    const orphans = pricingKeys.filter((key) => !present.has(key));
    if (orphans.length > 0) editor.discardDrafts(orphans);
  });

  /** Saves the prices; resolves `true` when it saved (or had nothing to save), else `false`. */
  const run = () =>
    new Promise<boolean>((resolve) => {
      if (saving || sending.current) return resolve(false);
      const payload = toPricingPayload(drafts, revision);
      setInvalid(false);
      setTooMany(false);
      setRefused(false);
      if (payload.invalidKeys.length > 0) {
        editor.setFailedKeys(new Set(payload.invalidKeys));
        setInvalid(true);
        return resolve(false);
      }
      const sent = Object.fromEntries(
        Object.entries(drafts).filter(([key]) => isPricingKey(key)),
      );
      const changes = payload.items.length + payload.costLines.length;
      if (changes === 0) {
        // Every cost and amount equals what is stored: there is nothing to send.
        editor.resetDrafts(sent, isPricingKey);
        return resolve(true);
      }
      if (changes > UNIT_COST_SAVE_MAX) {
        setTooMany(true);
        return resolve(false);
      }
      sending.current = true;
      edits.saveUnitCosts.mutate(
        {
          ...(payload.items.length > 0 && { items: payload.items }),
          ...(payload.costLines.length > 0 && { costLines: payload.costLines }),
        },
        {
          onSettled: () => {
            sending.current = false;
          },
          onSuccess: () => {
            editor.setFailedKeys(new Set());
            editor.resetDrafts(sent, isPricingKey);
            resolve(true);
          },
          onError: (error) => {
            resolve(false);
            const status = isAxiosError(error)
              ? error.response?.status
              : undefined;
            // 409: the revision is priced or superseded. 404: a line of the page is not in the
            // revision any more. Either way these drafts belong to a revision that is gone.
            if (status === 409 || status === 404) {
              editor.discardDrafts(pricingKeys);
              editor.setFailedKeys(new Set());
              // The bar unmounts once the refetch shows the revision priced or superseded, so the
              // reason is told through the notifier, which outlives it.
              showError(t("priceStale"));
              void qc.invalidateQueries({
                queryKey: estimateQueryKeys.detailAll(estimateId),
              });
              return;
            }
            const cells = new Set<string>();
            for (const path of refusalPaths(error)) {
              const item = /^items\.(\d+)\.unitCost/.exec(path);
              const cost = /^costLines\.(\d+)\.amount/.exec(path);
              let key: string | undefined;
              if (item) key = payload.itemKeys[Number(item[1])];
              else if (cost) key = payload.costKeys[Number(cost[1])];
              if (key) cells.add(key);
            }
            editor.setFailedKeys(cells);
            if (status === 400 && cells.size === 0) setRefused(true);
          },
        },
      );
    });

  const save = () => {
    void run();
  };

  // The newest run, which the editor calls when a tab is closed with "Save and close".
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  });
  const { registerSave } = editor;
  useEffect(() => {
    registerSave(() => runRef.current());
    return () => registerSave(null);
  }, [registerSave]);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border-secondary bg-surface-secondary px-3 py-2">
        <span
          role="status"
          className={
            dirty
              ? "text-sm font-semibold text-warning-text"
              : "text-sm text-text-secondary"
          }
        >
          {dirty ? t("unsaved") : t("clean")}
        </span>
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            className="cursor-pointer rounded-md border border-border-secondary px-3 py-1 text-sm disabled:cursor-default disabled:opacity-50"
            disabled={!canUndo || saving}
            onClick={undo}
          >
            {t("undo")}
          </button>
          <button
            type="button"
            className="cursor-pointer rounded-md border border-border-secondary px-3 py-1 text-sm disabled:cursor-default disabled:opacity-50"
            disabled={!canRedo || saving}
            onClick={redo}
          >
            {t("redo")}
          </button>
          <button
            type="button"
            className="cursor-pointer rounded-md bg-brand px-4 py-1 text-sm font-semibold text-white disabled:cursor-default disabled:opacity-50"
            disabled={!dirty || saving}
            onClick={save}
          >
            {saving ? t("saving") : t("save")}
          </button>
        </div>
      </div>
      {invalid ? (
        <p role="alert" className="text-sm text-danger-text">
          {t("invalid")}
        </p>
      ) : null}
      {tooMany ? (
        <p role="alert" className="text-sm text-danger-text">
          {t("tooMany", { max: UNIT_COST_SAVE_MAX })}
        </p>
      ) : null}
      {refused ? (
        <p role="alert" className="text-sm text-danger-text">
          {t("refused")}
        </p>
      ) : null}
    </div>
  );
}
