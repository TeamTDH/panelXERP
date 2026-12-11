"use client";

import { useCallback, useRef, useState } from "react";

import { parseTsv, toTsv } from "@plugins/sales/estimate/utils/grid-clipboard";
import {
  parseMargin,
  parseMarginInput,
} from "@plugins/sales/quotation/utils/quotation-drafts";

import type React from "react";

/** The rows between the anchor and the focus, both ends included. */
interface Selection {
  anchor: number;
  focus: number;
}

interface UseMarginGridOptions {
  /** The panel (line) ids in row order: row 0 is the first panel of the quotation. */
  lineIds: readonly number[];
  /** False for a version that is not a draft or a reader without edit rights: nothing is taken. */
  enabled: boolean;
  /** What the row's margin holds now: the typed text, or the stored value. */
  textOf: (row: number) => string;
  keyOf: (lineId: number) => string;
  /** Writes entries into the draft as one undo step. */
  apply: (entries: Record<string, string>) => void;
}

const isCell = (target: EventTarget) =>
  target instanceof HTMLElement && target.dataset.gridCell !== undefined;

/** A margin as the clipboard carries it: a decimal comma, as the screen shows it. */
const toClipboard = (text: string) => {
  const value = parseMargin(text);
  return (value === null ? text : String(value)).replace(".", ",");
};

/**
 * Excel-style selection over the margin column of the quotation: one cell per panel, though each
 * panel is a table of its own. Click, drag, Shift+click and Shift+arrows select; a paste writes
 * one value per row (or one value over the whole block), Ctrl+Enter fills the block with the
 * active cell, and Ctrl+C copies it. Every write is one undo step, and a value the margin does
 * not accept marks its cell and is counted, not drafted.
 */
export function useMarginGrid({
  lineIds,
  enabled,
  textOf,
  keyOf,
  apply,
}: UseMarginGridOptions) {
  const [selection, setSelection] = useState<Selection | null>(null);
  const [refused, setRefused] = useState<ReadonlySet<number>>(new Set());
  const [skipped, setSkipped] = useState(0);
  const dragging = useRef(false);
  const inputs = useRef(new Map<number, HTMLElement>());

  /** Takes the red marks and the "skipped" notice away. */
  const clearMarks = useCallback(() => {
    setRefused((current) => (current.size === 0 ? current : new Set()));
    setSkipped(0);
  }, []);

  const last = lineIds.length - 1;
  const clamp = (row: number) => Math.min(Math.max(row, 0), last);
  // Clamped: a refetch can drop panels while the selection still points at them.
  const bounds = (range: Selection) => ({
    top: Math.min(range.anchor, range.focus),
    bottom: Math.min(Math.max(range.anchor, range.focus), last),
  });
  const inSelection = (row: number) =>
    selection !== null &&
    row >= Math.min(selection.anchor, selection.focus) &&
    row <= Math.max(selection.anchor, selection.focus);

  const place = (row: number) => {
    setSelection({ anchor: row, focus: row });
    const input = inputs.current.get(row);
    input?.focus();
    if (input instanceof HTMLInputElement) input.select();
  };
  /** Grows the selection from its anchor; the keyboard focus stays where it is. */
  const extend = (from: number, to: number) =>
    setSelection((current) => ({ anchor: current?.anchor ?? from, focus: to }));

  /** Drafts every row whose value is a margin; marks the rest and counts them as skipped. */
  const write = (cells: ReadonlyArray<[number, number | null]>, extra = 0) => {
    const entries: Record<string, string> = {};
    const marked = new Set<number>();
    for (const [row, value] of cells) {
      if (value === null) marked.add(lineIds[row]);
      else entries[keyOf(lineIds[row])] = String(value);
    }
    if (Object.keys(entries).length > 0) apply(entries);
    setRefused(marked);
    setSkipped(marked.size + extra);
  };

  const rowsOf = (range: Selection) => {
    const { top, bottom } = bounds(range);
    return Array.from({ length: bottom - top + 1 }, (_, index) => top + index);
  };

  const onPaste = (event: React.ClipboardEvent) => {
    if (!enabled || !selection || !isCell(event.target)) return;
    const pasted = parseTsv(event.clipboardData.getData("text/plain"));
    if (pasted.length === 0) return;
    event.preventDefault();
    // Only the first column of a pasted block is read: there is one column to put it in.
    const column = pasted.map((cells) => cells[0] ?? "");
    if (column.length === 1) {
      // One value over the selection fills every row of it.
      const value = parseMarginInput(column[0]);
      write(rowsOf(selection).map((row) => [row, value]));
      return;
    }
    const { top } = bounds(selection);
    const cells: Array<[number, number | null]> = [];
    let beyond = 0;
    column.forEach((text, offset) => {
      if (top + offset > last) beyond += 1;
      else cells.push([top + offset, parseMarginInput(text)]);
    });
    write(cells, beyond);
  };

  const onCopy = (event: React.ClipboardEvent) => {
    if (!enabled || !selection || !isCell(event.target)) return;
    const target = event.target as HTMLElement;
    const { top, bottom } = bounds(selection);
    // Part of the text of one cell, picked with the mouse, is an ordinary copy of that text. The
    // whole text selected (as moving into a cell does) is the cell, or the block.
    const partial =
      target instanceof HTMLInputElement &&
      target.selectionStart !== null &&
      target.selectionStart !== target.selectionEnd &&
      !(
        target.selectionStart === 0 &&
        target.selectionEnd === target.value.length
      );
    if (partial && top === bottom) return;
    event.clipboardData.setData(
      "text/plain",
      toTsv(rowsOf(selection).map((row) => [toClipboard(textOf(row))])),
    );
    event.preventDefault();
  };

  const onCellKeyDown = (event: React.KeyboardEvent, here: number) => {
    // Enter that commits an IME word (Vietnamese Telex) must not leave the cell.
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      if (!selection) return;
      const value = parseMargin(textOf(here));
      write(rowsOf(selection).map((row) => [row, value]));
      return;
    }
    // Ctrl, Alt and Meta with an arrow or Enter belong to the browser, not to the grid.
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const step = (delta: number) => {
      // Shift grows the selection from its moving end; a plain key moves from the active cell.
      const from = event.shiftKey ? (selection?.focus ?? here) : here;
      const next = clamp(from + delta);
      if (event.shiftKey && event.key !== "Enter") extend(here, next);
      else place(next);
    };
    if (event.key === "Enter") {
      event.preventDefault();
      step(event.shiftKey ? -1 : 1);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      step(event.key === "ArrowDown" ? 1 : -1);
    }
  };

  /** Props that make a margin input a cell of the grid. */
  const cellProps = (row: number) => ({
    "data-grid-cell": "",
    ref: (element: HTMLElement | null) => {
      if (element) inputs.current.set(row, element);
      else inputs.current.delete(row);
    },
    onKeyDown: (event: React.KeyboardEvent) => onCellKeyDown(event, row),
    onFocus: () =>
      setSelection((current) =>
        current !== null &&
        row >= Math.min(current.anchor, current.focus) &&
        row <= Math.max(current.anchor, current.focus)
          ? current
          : { anchor: row, focus: row },
      ),
  });

  /** Props for the table cell around the input: the mouse selects, the selection shows. */
  const tdProps = (row: number) => ({
    "data-selected": inSelection(row) ? "true" : undefined,
    onMouseDown: (event: React.MouseEvent) => {
      if (event.button !== 0) return;
      if (event.shiftKey && selection) {
        extend(selection.anchor, row);
        return;
      }
      dragging.current = true;
      setSelection({ anchor: row, focus: row });
    },
    onMouseEnter: (event: React.MouseEvent) => {
      if (!dragging.current) return;
      // The button was let go where no mouseup reaches us (a native text drag): the drag is over.
      if ((event.buttons & 1) === 0) {
        dragging.current = false;
        return;
      }
      extend(row, row);
    },
  });

  /** Handlers for the element around every panel: a paste or copy aimed at a cell is ours. */
  const wrapperProps = {
    onPaste,
    onCopy,
    onMouseUp: () => {
      dragging.current = false;
    },
    onMouseLeave: () => {
      dragging.current = false;
    },
  };

  return {
    inSelection,
    refused,
    skipped,
    clearMarks,
    cellProps,
    tdProps,
    wrapperProps,
  };
}
