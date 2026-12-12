"use client";

import { isAxiosError } from "axios";
import { useTranslations } from "next-intl";
import React, { useEffect, useId, useRef, useState } from "react";

import {
  fetchItemPickerItem,
  fetchItemPickerPage,
  resolveItemPickerCode,
} from "@plugins/catalog/_shared/gateways/item-gateway";
import { parseTsv } from "@plugins/sales/estimate/utils/grid-clipboard";

import type { Item } from "@plugins/catalog/item/types";

const SUGGESTION_LIMIT = 8;
const SUGGEST_DELAY_MS = 250;
/** Same cap as a pasted block of quantities: more codes than this are reported, not looked up. */
export const CODE_PASTE_MAX = 200;
const LOOKUP_PARALLEL = 5;
const MAX_LOOKUP_LENGTH = 255;

interface EstimateCodeCellProps {
  panelId: number;
  /**
   * Writes entries into the draft as one undo step. The function form is given the latest draft,
   * so temporary line ids are chosen when the entries are written, not when they were asked for.
   */
  onAdd: (
    entries: (
      present: Readonly<Record<string, string>>,
    ) => Record<string, string>,
  ) => void;
  disabled?: boolean;
}

// Temporary line ids count down from the load time and are never reused: not by a line added
// while another is being saved, nor against a stored draft that is still waiting to be restored.
let lastNewLineId = -Date.now();

/** The entries of new draft lines for `items`, with temporary ids below every existing one. */
function newLineEntries(
  panelId: number,
  drafts: Readonly<Record<string, string>>,
  items: Item[],
): Record<string, string> {
  const used = Object.keys(drafts).flatMap((key) => {
    const match = /^new:(-\d+):/.exec(key);
    return match ? [Number(match[1])] : [];
  });
  let id = Math.min(lastNewLineId, ...used);
  const entries: Record<string, string> = {};
  for (const item of items) {
    id -= 1;
    entries[`new:${id}:panelId`] = String(panelId);
    entries[`new:${id}:itemId`] = String(item.id);
    entries[`new:${id}:itemCode`] = item.code;
    entries[`new:${id}:itemName`] = item.name;
    entries[`new:${id}:itemBrand`] = item.brand ?? "";
    entries[`new:${id}:itemUnit`] = item.unit;
    entries[`new:${id}:quantity`] = "1";
    // A preview, never sent: the server prices the line on Save. A reader who may not see
    // prices gets no `referencePrice` at all, so no key is written for them.
    if (item.referencePrice !== undefined) {
      entries[`new:${id}:unitCost`] = String(item.referencePrice ?? 0);
    }
  }
  lastNewLineId = id;
  return entries;
}

/** The catalog item whose code is exactly `code` (case aside), or `null`. */
export async function findByCode(code: string): Promise<Item | null> {
  // The server refuses a longer value, and no item has a code that long.
  if (code.length > MAX_LOOKUP_LENGTH) return null;
  try {
    const hit = await resolveItemPickerCode(code);
    // The route also matches a barcode: only a code counts here.
    if (hit.code.toUpperCase() !== code.toUpperCase()) return null;
    return await fetchItemPickerItem(hit.id);
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 404) return null;
    throw error;
  }
}

/**
 * The catalog items that match `text`, searched a moment after the last key, with the one the
 * arrows are on. Only the latest search may fill the list; an older, slower answer is dropped.
 */
export function useItemSuggestions(text: string, enabled = true) {
  const [suggestions, setSuggestions] = useState<Item[]>([]);
  const [active, setActive] = useState(0);
  const searchId = useRef(0);

  useEffect(() => {
    const search = text.trim();
    const current = ++searchId.current;
    if (!enabled || !search) return;
    const timer = setTimeout(() => {
      fetchItemPickerPage({ page: 1, limit: SUGGESTION_LIMIT, search })
        .then((page) => {
          if (current !== searchId.current) return;
          setSuggestions(page.data);
          setActive(0);
        })
        .catch(() => {
          if (current === searchId.current) setSuggestions([]);
        });
    }, SUGGEST_DELAY_MS);
    return () => {
      clearTimeout(timer);
      searchId.current += 1;
    };
  }, [text, enabled]);

  /** Empties the list and drops any search still on its way. */
  const clear = () => {
    searchId.current += 1;
    setSuggestions([]);
  };

  return { suggestions, active, setActive, clear };
}

/**
 * The Code cell of a new line: typing suggests catalog items, choosing one adds a draft line with
 * its name, brand and unit; pasting a column of codes adds a draft line per code the catalog
 * knows and marks the cell when some are not in it.
 */
export function EstimateCodeCell({
  panelId,
  onAdd,
  disabled,
}: EstimateCodeCellProps) {
  const t = useTranslations("estimate.bom.codeCell");
  const listId = useId();
  const [text, setText] = useState("");
  const [report, setReport] = useState<{
    unknown: string[];
    skipped: number;
    failed: string[];
  } | null>(null);
  const { suggestions, active, setActive, clear } = useItemSuggestions(text);

  const choose = (item: Item) => {
    onAdd((present) => newLineEntries(panelId, present, [item]));
    setText("");
    clear();
    setReport(null);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (suggestions.length === 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive(
        (index) => (index + step + suggestions.length) % suggestions.length,
      );
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(suggestions[active]);
    } else if (event.key === "Escape") {
      clear();
    }
  };

  const onPaste = async (event: React.ClipboardEvent<HTMLInputElement>) => {
    const column = parseTsv(event.clipboardData.getData("text/plain"))
      .map((cells) => (cells[0] ?? "").trim())
      .filter(Boolean);
    // One code is an ordinary paste into the box, and shows its suggestions.
    if (column.length < 2) return;
    event.preventDefault();

    const codes = column.slice(0, CODE_PASTE_MAX);
    const found: Array<Item | null | undefined> = new Array(codes.length);
    let next = 0;
    // A few lookups at a time: a 200-code paste must not open 200 requests at once.
    const worker = async () => {
      while (next < codes.length) {
        const index = next++;
        try {
          found[index] = await findByCode(codes[index]);
        } catch {
          // Left `undefined`: reported below as not looked up.
        }
      }
    };
    await Promise.all(Array.from({ length: LOOKUP_PARALLEL }, worker));

    const items = found.filter((item): item is Item => Boolean(item));
    if (items.length > 0) {
      onAdd((present) => newLineEntries(panelId, present, items));
    }
    setText("");
    clear();
    setReport({
      unknown: codes.filter((_, index) => found[index] === null),
      skipped: column.length - codes.length,
      failed: codes.filter((_, index) => found[index] === undefined),
    });
  };

  const invalid =
    report !== null && (report.unknown.length > 0 || report.failed.length > 0);

  return (
    <div className="relative max-w-xs">
      <input
        type="text"
        role="combobox"
        aria-expanded={suggestions.length > 0}
        aria-controls={suggestions.length > 0 ? listId : undefined}
        aria-activedescendant={
          suggestions.length > 0 ? `${listId}-${active}` : undefined
        }
        aria-label={t("label")}
        aria-invalid={invalid || undefined}
        placeholder={t("placeholder")}
        value={text}
        disabled={disabled}
        onChange={(event) => {
          setText(event.target.value);
          // The list belongs to the text before this key: Enter must not pick from it.
          clear();
          setReport(null);
        }}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        className={`w-full rounded-md border bg-surface-primary px-2 py-1.5 text-sm font-mono ${invalid ? "border-danger-text" : "border-border-secondary"}`}
      />
      {suggestions.length > 0 ? (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-10 mt-1 max-h-60 w-80 overflow-auto rounded-md border border-border-secondary bg-surface-primary shadow-lg"
        >
          {suggestions.map((item, index) => (
            <li
              key={item.id}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              className={`cursor-pointer px-2 py-1.5 text-sm ${index === active ? "bg-info-bg" : ""}`}
              // mousedown, not click: the input's blur must not close the list first.
              onMouseDown={(event) => {
                event.preventDefault();
                choose(item);
              }}
            >
              <span className="font-mono">{item.code}</span> {item.name}
            </li>
          ))}
        </ul>
      ) : null}
      {report ? (
        <p role="status" className="mt-1 text-sm text-danger-text">
          {[
            report.unknown.length > 0
              ? t("unknown", { codes: report.unknown.join(", ") })
              : null,
            report.skipped > 0
              ? t("overLimit", { count: report.skipped })
              : null,
            report.failed.length > 0
              ? t("lookupFailed", { codes: report.failed.join(", ") })
              : null,
          ]
            .filter(Boolean)
            .join(" ")}
        </p>
      ) : null}
    </div>
  );
}
