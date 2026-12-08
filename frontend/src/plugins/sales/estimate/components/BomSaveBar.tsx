"use client";

import { useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { useTranslations } from "next-intl";
import React, { useEffect, useRef, useState } from "react";

import { estimateQueryKeys } from "@plugins/sales/estimate/constants";
import {
  draftKey,
  newLineIds,
  parseDraft,
  type Drafts,
} from "@plugins/sales/estimate/utils/estimate-drafts";

import type { EstimateEditor } from "@plugins/sales/estimate/hooks/useEstimateEditor";
import type {
  BulkBomLinesDto,
  EstimateRevision,
} from "@plugins/sales/estimate/types";

interface BomSavePayload {
  dto: BulkBomLinesDto;
  /** Per `update[i]` and `create[i]`, the draft keys behind it, to mark a refused line. */
  updateKeys: string[][];
  createKeys: string[][];
  /** Draft keys that hold something the server would refuse; nothing is sent while any exist. */
  invalidKeys: string[];
}

/**
 * What the drafts change in the revision as loaded: the quantity and note of saved lines that
 * differ from the stored ones, and the new lines typed or pasted in. Entries equal to what is
 * stored add nothing.
 */
export function toBulkPayload(
  drafts: Drafts,
  revision: EstimateRevision,
): BomSavePayload {
  const payload: BomSavePayload = {
    dto: {
      baseUpdatedAt: revision.updatedAt ?? "",
      update: [],
      create: [],
    },
    updateKeys: [],
    createKeys: [],
    invalidKeys: [],
  };

  for (const panel of revision.panels) {
    for (const line of panel.bomLines) {
      const quantityKey = draftKey({
        kind: "bom",
        id: line.id,
        field: "quantity",
      });
      const noteKey = draftKey({ kind: "bom", id: line.id, field: "note" });
      const change: BulkBomLinesDto["update"][number] = {
        id: line.id,
        panelId: panel.id,
      };

      if (drafts[quantityKey] !== undefined) {
        const quantity = parseDraft(drafts[quantityKey], { positive: true });
        if (quantity === null) payload.invalidKeys.push(quantityKey);
        else if (quantity !== line.quantity) change.quantity = quantity;
      }
      if (drafts[noteKey] !== undefined) {
        const note = drafts[noteKey].trim();
        if (note !== (line.note ?? "")) change.note = note || null;
      }
      if (change.quantity !== undefined || change.note !== undefined) {
        payload.dto.update.push(change);
        payload.updateKeys.push([quantityKey, noteKey]);
      }
    }

    for (const id of newLineIds(drafts, panel.id)) {
      const key = (field: "quantity" | "note") =>
        draftKey({ kind: "new", id, field });
      const quantity = parseDraft(drafts[key("quantity")] ?? "", {
        positive: true,
      });
      if (quantity === null) {
        payload.invalidKeys.push(key("quantity"));
        continue;
      }
      const note = (drafts[key("note")] ?? "").trim() || null;
      const itemId = Number(drafts[`new:${id}:itemId`]);
      payload.dto.create.push(
        itemId > 0
          ? { panelId: panel.id, itemId, quantity, note }
          : {
              panelId: panel.id,
              itemName: drafts[`new:${id}:itemName`] ?? "",
              itemUnit: drafts[`new:${id}:itemUnit`] ?? "",
              itemBrand: drafts[`new:${id}:itemBrand`] ?? null,
              quantity,
              note,
            },
      );
      payload.createKeys.push([key("quantity"), key("note")]);
    }
  }
  return payload;
}

/** Keys the grid Save carries; panel quantities and costs are committed by their own requests. */
const isGridKey = (key: string) =>
  key.startsWith("new:") || /^bom:\d+:(quantity|note)$/.test(key);

/** The draft keys named by the server's per-field messages ("update.0.quantity must be…"). */
function refusedKeys(error: unknown, payload: BomSavePayload): string[] {
  if (!isAxiosError(error) || error.response?.status !== 400) return [];
  const raw = (error.response.data as { message?: unknown } | undefined)
    ?.message;
  const messages = Array.isArray(raw) ? raw : [];
  const keys: string[] = [];
  for (const message of messages) {
    const match = /^(update|create)\.(\d+)\.(quantity|note)/.exec(
      String(message),
    );
    if (!match) continue;
    const group =
      match[1] === "update" ? payload.updateKeys : payload.createKeys;
    const [quantityKey, noteKey] = group[Number(match[2])] ?? [];
    const key = match[3] === "quantity" ? quantityKey : noteKey;
    if (key) keys.push(key);
  }
  return keys;
}

interface BomSaveBarProps {
  editor: EstimateEditor;
  revision: EstimateRevision;
  estimateId: number;
}

/**
 * The one Save of the grid: it sends every unsaved quantity, note and new line of the revision
 * in a single request, and stands next to undo and redo. Until it is pressed nothing of the
 * grid is stored.
 */
export function BomSaveBar({ editor, revision, estimateId }: BomSaveBarProps) {
  const t = useTranslations("estimate.save");
  const qc = useQueryClient();
  const [conflict, setConflict] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const { drafts, dirty, edits, canUndo, canRedo, undo, redo } = editor;
  const saving = edits.saveBomLines.isPending;
  // The pending flag lags one render behind a fast second click; the ref closes that gap.
  const sending = useRef(false);

  // Leaving the page with unsaved changes loses them: let the browser ask first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // Ctrl+Z / Ctrl+Y in the grid (or on the bare page) step through the draft.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const target = event.target as HTMLElement;
      const inGrid =
        target === document.body || target.dataset?.gridCell !== undefined;
      if (!inGrid) return;
      const key = event.key.toLowerCase();
      if (key === "z" && !event.shiftKey) undo();
      else if (key === "y" || (key === "z" && event.shiftKey)) redo();
      else return;
      event.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  const save = () => {
    if (saving || sending.current) return;
    const payload = toBulkPayload(drafts, revision);
    setConflict(false);
    setInvalid(false);
    if (payload.invalidKeys.length > 0) {
      editor.setFailedKeys(new Set(payload.invalidKeys));
      setInvalid(true);
      return;
    }
    const sent = Object.fromEntries(
      Object.entries(drafts).filter(([key]) => isGridKey(key)),
    );
    if (payload.dto.update.length + payload.dto.create.length === 0) {
      // Every entry equals what is stored: there is nothing to send.
      editor.resetDrafts(sent, isGridKey);
      return;
    }
    sending.current = true;
    edits.saveBomLines.mutate(payload.dto, {
      onSettled: () => {
        sending.current = false;
      },
      onSuccess: () => {
        editor.setFailedKeys(new Set());
        editor.resetDrafts(sent, isGridKey);
      },
      onError: (error) => {
        if (isAxiosError(error) && error.response?.status === 409) {
          setConflict(true);
        }
        editor.setFailedKeys(new Set(refusedKeys(error, payload)));
      },
    });
  };

  const reload = () => {
    editor.resetDrafts(drafts);
    editor.setFailedKeys(new Set());
    setConflict(false);
    void qc.invalidateQueries({
      queryKey: estimateQueryKeys.detailAll(estimateId),
    });
  };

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
            disabled={!dirty || saving || !revision.updatedAt}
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
      {conflict ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 text-sm text-danger-text"
        >
          <span>{t("conflict")}</span>
          <button
            type="button"
            className="cursor-pointer rounded-md border border-danger-text px-3 py-1 font-semibold"
            onClick={reload}
          >
            {t("reload")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
