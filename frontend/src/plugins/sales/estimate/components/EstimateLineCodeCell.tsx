"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

import {
  findByCode,
  useItemSuggestions,
} from "@plugins/sales/estimate/components/EstimateCodeCell";
import {
  identityDrafts,
  identityKeys,
} from "@plugins/sales/estimate/utils/estimate-drafts";

import type { Item } from "@plugins/catalog/item/types";
import type { EstimateEditor } from "@plugins/sales/estimate/hooks/useEstimateEditor";

interface EstimateLineCodeCellProps {
  lineId: number;
  /** What the saved line holds: the item it is linked to (null for a free line) and its code. */
  savedItemId: number | null;
  savedCode: string;
  editor: EstimateEditor;
  /** Whether the reader may see reference prices; without it the price is left to the server. */
  canSeePrice: boolean;
  label: string;
  unknownText: string;
  /** The grid's own handlers and ref for a cell, put on the input. */
  cell: React.InputHTMLAttributes<HTMLInputElement> & {
    ref: (element: HTMLElement | null) => void;
  };
}

/** The tallest the suggestion list gets (`max-h-60`), to tell whether it fits below the cell. */
const LIST_HEIGHT = 240;

/** The draft entry that says a typed code is being looked up. */
const lookupKeyOf = (lineId: number) => `bom:${lineId}:lookup`;

/**
 * The Code cell of a saved line. Typing suggests catalog items; choosing one (or leaving the
 * cell with an exact code) relinks the line in one undo step: its name, brand, unit and price
 * follow the item when the line is saved. A code the catalog does not know stays as typed, marks
 * the cell and blocks Save.
 */
export function EstimateLineCodeCell({
  lineId,
  savedItemId,
  savedCode,
  editor,
  canSeePrice,
  label,
  unknownText,
  cell,
}: EstimateLineCodeCellProps) {
  const listId = useId();
  const { drafts, setDraft, setDrafts, removeDrafts, discardDrafts } = editor;
  const codeKey = `bom:${lineId}:itemCode`;
  const chosen = drafts[`bom:${lineId}:itemId`] !== undefined;
  const text = drafts[codeKey] ?? savedCode;
  // The list opens for what the reader typed, not for the code the line already holds.
  const [typed, setTyped] = useState(false);
  const { suggestions, active, setActive, clear } = useItemSuggestions(
    text,
    typed,
  );
  // A lookup that was overtaken (another key, another item, the cell gone) must not write.
  const lookup = useRef(0);
  const [unknown, setUnknown] = useState(false);
  // The list is drawn at the input's place on the page: the table around it scrolls and would
  // cut a list that sits inside it.
  const inputEl = useRef<HTMLInputElement | null>(null);
  const listEl = useRef<HTMLUListElement | null>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  // The latest editor functions, for the answer of a lookup that arrives after a re-render.
  const latest = useRef({ discardDrafts, setDrafts, removeDrafts });
  const looking = useRef(false);
  useEffect(() => {
    latest.current = { discardDrafts, setDrafts, removeDrafts };
  });

  // A lookup still on its way when the cell goes away must not leave its flag locking Save.
  useEffect(
    () => () => {
      lookup.current += 1;
      if (looking.current) latest.current.discardDrafts([lookupKeyOf(lineId)]);
    },
    [lineId],
  );

  useEffect(() => {
    if (suggestions.length === 0 || !inputEl.current) return;
    setAnchor(inputEl.current.getBoundingClientRect());
    // The page moved under the list: close it rather than leave it behind.
    const close = (event: Event) => {
      // The list scrolls inside itself (a long answer): that is not the page moving.
      if (
        event.target instanceof Node &&
        listEl.current?.contains(event.target)
      ) {
        return;
      }
      clear();
    };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
    // `clear` only bumps a counter and empties the list: it is not a dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestions.length]);

  const apply = (item: Item) => {
    lookup.current += 1;
    looking.current = false;
    setUnknown(false);
    const {
      discardDrafts: discard,
      setDrafts: set,
      removeDrafts: drop,
    } = latest.current;
    discard([lookupKeyOf(lineId)]);
    if (item.id === savedItemId) {
      // The item the line already has: nothing to change, nothing to save.
      drop(identityKeys(lineId));
      return;
    }
    set(
      identityDrafts(lineId, {
        id: item.id,
        code: item.code,
        name: item.name,
        brand: item.brand,
        unit: item.unit,
        referencePrice: canSeePrice ? (item.referencePrice ?? null) : undefined,
      }),
    );
  };

  const choose = (item: Item) => {
    setTyped(false);
    clear();
    apply(item);
  };

  const resolve = (code: string) => {
    const token = ++lookup.current;
    looking.current = true;
    setDraft({ kind: "bom", id: lineId, field: "lookup" }, "1");
    const done = () => {
      looking.current = false;
      latest.current.discardDrafts([lookupKeyOf(lineId)]);
    };
    findByCode(code)
      .then((item) => {
        if (token !== lookup.current) return;
        if (item) apply(item);
        else {
          done();
          setUnknown(true);
        }
      })
      .catch(() => {
        if (token !== lookup.current) return;
        done();
        setUnknown(true);
      });
  };

  const onBlur = () => {
    setTyped(false);
    clear();
    if (chosen || drafts[codeKey] === undefined) return;
    const code = text.trim();
    if (code === savedCode) {
      removeDrafts(identityKeys(lineId));
      setUnknown(false);
      return;
    }
    if (code === "") {
      setUnknown(true);
      return;
    }
    resolve(code);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    // A modified key or a word being composed belongs to the grid or the input method.
    const plain =
      !event.shiftKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.nativeEvent.isComposing;
    if (suggestions.length > 0 && plain) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        setActive(
          (index) => (index + step + suggestions.length) % suggestions.length,
        );
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        choose(suggestions[active]);
        return;
      }
      if (event.key === "Escape") {
        clear();
        return;
      }
    }
    cell.onKeyDown?.(event);
  };

  const pendingCode = !chosen && text.trim() !== savedCode;
  const invalid =
    editor.failedKeys.has(codeKey) ||
    (pendingCode &&
      !typed &&
      !(lookupKeyOf(lineId) in drafts) &&
      (unknown || text.trim() === ""));

  return (
    <div className="relative">
      <input
        {...cell}
        ref={(element) => {
          inputEl.current = element;
          cell.ref(element);
        }}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-haspopup="listbox"
        aria-describedby={
          invalid && pendingCode ? `${listId}-error` : undefined
        }
        aria-expanded={suggestions.length > 0}
        aria-controls={suggestions.length > 0 ? listId : undefined}
        aria-activedescendant={
          suggestions.length > 0 ? `${listId}-${active}` : undefined
        }
        aria-label={label}
        aria-invalid={invalid || undefined}
        value={text}
        onChange={(event) => {
          const value = event.target.value;
          setTyped(true);
          setUnknown(false);
          clear();
          // A lookup of the text before this key must not write over what is typed now.
          lookup.current += 1;
          if (looking.current) {
            looking.current = false;
            discardDrafts([lookupKeyOf(lineId)]);
          }
          // Typing over a chosen item takes the choice back: the text is what counts again.
          if (chosen) removeDrafts(identityKeys(lineId), { [codeKey]: value });
          else setDraft({ kind: "bom", id: lineId, field: "itemCode" }, value);
        }}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
        className={`w-full min-w-24 rounded-md border bg-surface-primary px-2 py-1 font-mono text-sm ${invalid ? "border-danger-text" : "border-border-secondary"}`}
      />
      {suggestions.length > 0 && anchor
        ? createPortal(
            <ul
              id={listId}
              ref={listEl}
              role="listbox"
              // Grabbing the list's scrollbar must not take the focus off the input.
              onMouseDown={(event) => event.preventDefault()}
              style={
                // Near the bottom of the window the list opens upwards, not out of sight.
                anchor.bottom + LIST_HEIGHT > window.innerHeight &&
                anchor.top > LIST_HEIGHT
                  ? {
                      bottom: window.innerHeight - anchor.top + 4,
                      left: anchor.left,
                    }
                  : { top: anchor.bottom + 4, left: anchor.left }
              }
              className="fixed z-50 max-h-60 w-80 overflow-auto rounded-md border border-border-secondary bg-surface-primary shadow-lg"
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
            </ul>,
            document.body,
          )
        : null}
      {invalid && pendingCode ? (
        <p
          id={`${listId}-error`}
          role="alert"
          className="mt-1 text-xs text-danger-text"
        >
          {unknownText}
        </p>
      ) : null}
    </div>
  );
}
