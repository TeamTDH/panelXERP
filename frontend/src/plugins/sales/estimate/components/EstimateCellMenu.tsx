"use client";

import React, { useEffect, useId, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";

export interface CellMenuItem {
  key: string;
  label: string;
  onSelect: () => void;
  /** A refused item stays in the menu, readable and focusable; its action refuses again itself. */
  disabled?: boolean;
  /** Why the item is refused; read out with the item, not only shown as a tooltip. */
  reason?: string;
  /** The class of a color swatch drawn before the label. */
  swatchClass?: string;
}

export interface CellMenuSection {
  key: string;
  /** A named section is a group of the menu (the colors). */
  label?: string;
  items: CellMenuItem[];
}

interface EstimateCellMenuProps {
  /** The pointer position the menu opens at. */
  x: number;
  y: number;
  label: string;
  sections: CellMenuSection[];
  /** `restoreFocus` is true when the reader left the menu from inside (Escape, a choice). */
  onClose: (restoreFocus: boolean) => void;
}

/**
 * The context menu of a grid cell, drawn on the page body at the pointer. Arrow keys, Home and
 * End move between the items, Escape or a choice closes it and gives the focus back to the cell.
 * The items are rebuilt on every render of the grid, so a refusal always follows the latest state.
 */
export function EstimateCellMenu({
  x,
  y,
  label,
  sections,
  onClose,
}: EstimateCellMenuProps) {
  const menu = useRef<HTMLDivElement>(null);
  const reasonPrefix = useId();
  const items = (): HTMLElement[] =>
    Array.from(
      menu.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [],
    );

  // Kept on the screen: a menu opened low or at the right edge is moved back inside the window,
  // since a fixed menu cannot be scrolled to.
  useLayoutEffect(() => {
    const element = menu.current;
    if (!element) return;
    const box = element.getBoundingClientRect();
    element.style.top = `${Math.max(0, Math.min(y, window.innerHeight - box.height))}px`;
    element.style.left = `${Math.max(0, Math.min(x, window.innerWidth - box.width))}px`;
  }, [x, y]);

  useEffect(() => {
    items()[0]?.focus();
    const outside = (event: MouseEvent) => {
      if (!menu.current?.contains(event.target as Node)) onClose(false);
    };
    // The menu is placed once, so the page moving under it closes it.
    const dismiss = (event: Event) => {
      if (
        event.target instanceof Node &&
        menu.current?.contains(event.target)
      ) {
        return;
      }
      onClose(false);
    };
    document.addEventListener("mousedown", outside);
    window.addEventListener("resize", dismiss);
    window.addEventListener("scroll", dismiss, true);
    return () => {
      document.removeEventListener("mousedown", outside);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("scroll", dismiss, true);
    };
    // Opened once per mount; the close callback of a later render does the same thing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const move = (step: number | "first" | "last") => {
    const all = items();
    if (all.length === 0) return;
    const current = all.indexOf(document.activeElement as HTMLElement);
    let next = 0;
    if (step === "last") next = all.length - 1;
    else if (step !== "first") {
      next = (current + step + all.length) % all.length;
    }
    all[next].focus();
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        move(1);
        break;
      case "ArrowUp":
        event.preventDefault();
        move(-1);
        break;
      case "Home":
        event.preventDefault();
        move("first");
        break;
      case "End":
        event.preventDefault();
        move("last");
        break;
      case "Escape":
        event.preventDefault();
        event.stopPropagation();
        onClose(true);
        break;
      case "Tab":
        // Tab gives the focus back to the cell and goes on from there.
        onClose(true);
        break;
      default:
    }
  };

  const renderItem = (item: CellMenuItem) => {
    const reasonId =
      item.disabled && item.reason ? `${reasonPrefix}-${item.key}` : undefined;
    return (
      <React.Fragment key={item.key}>
        <button
          type="button"
          role="menuitem"
          tabIndex={-1}
          aria-disabled={item.disabled ? true : undefined}
          aria-describedby={reasonId}
          title={item.disabled ? item.reason : undefined}
          className={`flex w-full items-center gap-2 px-3 py-1.5 text-left ${item.disabled ? "cursor-not-allowed text-text-tertiary" : "cursor-pointer hover:bg-surface-secondary focus:bg-surface-secondary"} outline-none`}
          onClick={() => {
            // A refused item is still handed to its action, which keeps its own guard, and
            // leaves the menu open so the reason stays in view.
            item.onSelect();
            if (!item.disabled) onClose(true);
          }}
        >
          {item.swatchClass ? (
            <span
              aria-hidden="true"
              className={`inline-block h-3 w-3 rounded border border-border-secondary ${item.swatchClass}`}
            />
          ) : null}
          {item.label}
        </button>
        {reasonId ? (
          <span id={reasonId} className="sr-only">
            {item.reason}
          </span>
        ) : null}
      </React.Fragment>
    );
  };

  return createPortal(
    <div
      ref={menu}
      role="menu"
      aria-label={label}
      className="fixed z-50 min-w-48 rounded-md border border-border-secondary bg-surface-primary py-1 text-sm text-text-primary shadow-lg"
      style={{ top: y, left: x }}
      onKeyDown={onKeyDown}
    >
      {sections.map((section, index) => (
        <div
          key={section.key}
          role={section.label ? "group" : "none"}
          aria-label={section.label}
          className={index > 0 ? "border-t border-border-secondary" : undefined}
        >
          {section.label ? (
            <div
              aria-hidden="true"
              className="px-3 pt-1.5 text-xs font-semibold uppercase text-text-tertiary"
            >
              {section.label}
            </div>
          ) : null}
          {section.items.map(renderItem)}
        </div>
      ))}
    </div>,
    document.body,
  );
}
