"use client";

import { useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { useTranslations } from "next-intl";
import React, { useEffect, useRef, useState } from "react";

import { estimateQueryKeys } from "@plugins/sales/estimate/constants";
import {
  deleteKey,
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

/** One save carries at most this many changes (the server's limit, counted over all four lists). */
export const BULK_SAVE_MAX_CHANGES = 200;

interface BomSavePayload {
  /** All four lists are filled by every save, empty ones included. */
  dto: Required<BulkBomLinesDto>;
  /** Per `update[i]` and `create[i]`, the draft keys behind it, to mark a refused line. */
  updateKeys: string[][];
  createKeys: string[][];
  /** Per `panels[i]`, the draft key of its quantity. */
  panelKeys: string[];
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
      delete: [],
      panels: [],
    },
    updateKeys: [],
    createKeys: [],
    panelKeys: [],
    invalidKeys: [],
  };

  // Panels and lines come from the revision, never from the draft keys: a panel or a line that
  // is gone (deleted meanwhile) must not reach the server, which would refuse the whole save.
  for (const panel of revision.panels) {
    const panelKey = draftKey({
      kind: "panel",
      id: panel.id,
      field: "quantity",
    });
    if (drafts[panelKey] !== undefined) {
      const quantity = parseDraft(drafts[panelKey], {
        positive: true,
        integer: true,
      });
      if (quantity === null) payload.invalidKeys.push(panelKey);
      else if (quantity !== panel.quantity) {
        payload.dto.panels.push({ id: panel.id, quantity });
        payload.panelKeys.push(panelKey);
      }
    }

    for (const line of panel.bomLines) {
      // A line marked for deletion goes as it is: its cells are read only, so a blank quantity
      // left in them would never be fixed and must not block the save.
      if (drafts[deleteKey(line.id)] === "1") {
        payload.dto.delete.push(line.id);
        continue;
      }
      const quantityKey = draftKey({
        kind: "bom",
        id: line.id,
        field: "quantity",
      });
      const noteKey = draftKey({ kind: "bom", id: line.id, field: "note" });
      const change: NonNullable<BulkBomLinesDto["update"]>[number] = {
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

/** Keys the grid Save carries; unit costs and cost lines are committed by their own requests. */
const isGridKey = (key: string) =>
  key.startsWith("new:") ||
  /^bom:\d+:(quantity|note)$/.test(key) ||
  /^del:\d+$/.test(key) ||
  /^panel:\d+:quantity$/.test(key);

/**
 * The draft keys the server refused. Production answers `errors: [{ field: "update.0.quantity",
 * message }]` and keeps `message` as bare sentences; a pipe without that factory prefixes each
 * sentence with the path, so both are read.
 */
function refusedKeys(error: unknown, payload: BomSavePayload): string[] {
  if (!isAxiosError(error) || error.response?.status !== 400) return [];
  const data = error.response.data as
    { message?: unknown; errors?: unknown } | undefined;
  const paths: string[] = [];
  if (Array.isArray(data?.errors)) {
    for (const entry of data.errors as Array<{ field?: unknown }>) {
      if (typeof entry?.field === "string") paths.push(entry.field);
    }
  }
  if (Array.isArray(data?.message)) paths.push(...data.message.map(String));

  const keys = new Set<string>();
  for (const path of paths) {
    const match = /^(update|create|panels)\.(\d+)\.(quantity|note)/.exec(path);
    if (!match) continue;
    const index = Number(match[2]);
    let key: string | undefined;
    if (match[1] === "panels") {
      key = payload.panelKeys[index];
    } else {
      const group =
        match[1] === "update" ? payload.updateKeys : payload.createKeys;
      const [quantityKey, noteKey] = group[index] ?? [];
      key = match[3] === "quantity" ? quantityKey : noteKey;
    }
    if (key) keys.add(key);
  }
  return [...keys];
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
  // A save over the server's limit is not sent; a refusal that names no cell is told in words.
  const [tooMany, setTooMany] = useState(false);
  const [refused, setRefused] = useState(false);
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
    setTooMany(false);
    setRefused(false);
    if (payload.invalidKeys.length > 0) {
      editor.setFailedKeys(new Set(payload.invalidKeys));
      setInvalid(true);
      return;
    }
    const sent = Object.fromEntries(
      Object.entries(drafts).filter(([key]) => isGridKey(key)),
    );
    const changes =
      payload.dto.update.length +
      payload.dto.create.length +
      payload.dto.delete.length +
      payload.dto.panels.length;
    if (changes === 0) {
      // Every entry equals what is stored: there is nothing to send.
      editor.resetDrafts(sent, isGridKey);
      return;
    }
    if (changes > BULK_SAVE_MAX_CHANGES) {
      setTooMany(true);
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
        const status = isAxiosError(error) ? error.response?.status : undefined;
        if (status === 409) setConflict(true);
        const cells = refusedKeys(error, payload);
        editor.setFailedKeys(new Set(cells));
        // A 400 or 404 that names no cell (a bad list, a line or panel that is gone) has none
        // to mark, so it is told here and the draft stays.
        if ((status === 400 || status === 404) && cells.length === 0) {
          setRefused(true);
        }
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
      {tooMany ? (
        <p role="alert" className="text-sm text-danger-text">
          {t("tooMany", { max: BULK_SAVE_MAX_CHANGES })}
        </p>
      ) : null}
      {refused ? (
        <p role="alert" className="text-sm text-danger-text">
          {t("refused")}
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
