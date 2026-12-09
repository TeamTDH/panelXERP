"use client";

import { useTranslations } from "next-intl";
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { Icon } from "@/kernel/core/components/ui/Icon";

interface EstimateColumnFilterProps {
  /** The visible column title, used in the labels. */
  label: string;
  /** Every distinct saved value of the column. */
  values: readonly string[];
  /** The values let through; `undefined` means no filter on this column. */
  selected: readonly string[] | undefined;
  onChange: (next: readonly string[] | undefined) => void;
}

/**
 * The filter button of one column header and the popup it opens: a search box and one checkbox
 * per distinct value. With no filter, ticking a value shows only that value; ticking more adds
 * them. The popup is drawn on the page body so a short table does not clip it.
 */
export function EstimateColumnFilter({
  label,
  values,
  selected,
  onChange,
}: EstimateColumnFilterProps) {
  const t = useTranslations("estimate");
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [anchor, setAnchor] = useState({ top: 0, left: 0 });
  const button = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);

  const close = () => {
    setOpen(false);
    setSearch("");
    button.current?.focus();
  };

  useEffect(() => {
    if (!open) return undefined;
    const outside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (popup.current?.contains(target) || button.current?.contains(target)) {
        return;
      }
      setOpen(false);
      setSearch("");
    };
    // The popup is placed once from its button, so moving the page under it closes it.
    // Scrolling the list of values inside the popup is not the page moving under it.
    const dismiss = (event: Event) => {
      if (
        event.target instanceof Node &&
        popup.current?.contains(event.target)
      ) {
        return;
      }
      setOpen(false);
    };
    document.addEventListener("mousedown", outside);
    window.addEventListener("resize", dismiss);
    window.addEventListener("scroll", dismiss, true);
    return () => {
      document.removeEventListener("mousedown", outside);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("scroll", dismiss, true);
    };
  }, [open]);

  const toggleOpen = () => {
    if (!open) {
      const rect = button.current?.getBoundingClientRect();
      setAnchor({ top: rect?.bottom ?? 0, left: rect?.left ?? 0 });
    }
    setOpen((current) => !current);
  };

  const display = (value: string) => value || t("bom.filter.blank");
  const shown = values.filter((value) =>
    display(value).toLowerCase().includes(search.trim().toLowerCase()),
  );

  const toggle = (value: string) => {
    // With no filter every value counts as ticked: ticking one narrows to that value alone.
    if (selected === undefined) {
      onChange([value]);
      return;
    }
    const next = selected.includes(value)
      ? selected.filter((entry) => entry !== value)
      : [...selected, value];
    onChange(
      next.length === 0 || next.length === values.length ? undefined : next,
    );
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        className={`ml-1 inline-flex cursor-pointer align-middle ${selected ? "text-brand" : "text-text-tertiary"}`}
        aria-label={t("bom.filter.open", { column: label })}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggleOpen}
      >
        <Icon name="filter" size={14} />
      </button>
      {open
        ? createPortal(
            <div
              ref={popup}
              role="dialog"
              aria-label={t("bom.filter.title", { column: label })}
              className="fixed z-50 flex w-56 flex-col gap-2 rounded-md border border-border-secondary bg-surface-primary p-2 text-sm normal-case text-text-primary shadow-lg"
              style={{ top: anchor.top, left: anchor.left }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.stopPropagation();
                  close();
                }
              }}
            >
              <input
                type="search"
                autoFocus
                className="rounded-md border border-border-secondary bg-surface-primary px-2 py-1"
                placeholder={t("bom.filter.search")}
                aria-label={t("bom.filter.search")}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <div className="flex justify-between text-xs">
                <button
                  type="button"
                  className="cursor-pointer text-brand"
                  onClick={() => onChange(undefined)}
                >
                  {t("bom.filter.selectAll")}
                </button>
              </div>
              <ul className="flex max-h-56 flex-col gap-1 overflow-auto">
                {shown.length === 0 ? (
                  <li className="text-text-secondary">
                    {t("bom.filter.noMatch")}
                  </li>
                ) : null}
                {shown.map((value) => (
                  <li key={value || "__blank"}>
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        aria-label={display(value)}
                        checked={
                          selected === undefined || selected.includes(value)
                        }
                        onChange={() => toggle(value)}
                      />
                      <span className="truncate">{display(value)}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
