"use client";

import { useTranslations } from "next-intl";
import React, { useState } from "react";

import { Button } from "@/kernel/core/components/ui/Button";
import { FormInput } from "@/kernel/core/components/ui/FormInput";

import type { CreateBomLineDto } from "@plugins/sales/estimate/types";

/** The widths of the stored copy of the item on a BOM line. */
const NAME_MAX = 255;
const UNIT_MAX = 20;
const BRAND_MAX = 255;

export type FreeLine = Pick<
  CreateBomLineDto,
  "itemName" | "itemUnit" | "itemBrand"
>;

interface EstimateFreeLineFormProps {
  disabled?: boolean;
  /** Adds the material; `done` closes the form once the line is saved. */
  onAdd: (line: FreeLine, done: () => void) => void;
}

/**
 * Adds a material that is not in the catalog: the engineer types its name and unit (brand is
 * optional) and it joins the panel with quantity 1, like a picked catalog item. Sales prices it
 * later, and purchasing creates the catalog item by hand.
 */
export function EstimateFreeLineForm({
  disabled,
  onAdd,
}: EstimateFreeLineFormProps) {
  const t = useTranslations("estimate");
  const tCommon = useTranslations("common");
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("");
  const [brand, setBrand] = useState("");

  const close = () => {
    setOpen(false);
    setName("");
    setUnit("");
    setBrand("");
  };

  if (!open) {
    return (
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t("bom.addFreeLine")}
      </Button>
    );
  }

  const canAdd = !disabled && name.trim() !== "" && unit.trim() !== "";

  return (
    <div className="flex flex-wrap items-end gap-2">
      <FormInput
        label={t("bom.freeLine.name")}
        aria-label={t("bom.freeLine.name")}
        required
        maxLength={NAME_MAX}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <FormInput
        label={t("bom.freeLine.unit")}
        aria-label={t("bom.freeLine.unit")}
        required
        maxLength={UNIT_MAX}
        value={unit}
        onChange={(event) => setUnit(event.target.value)}
      />
      <FormInput
        label={t("bom.freeLine.brand")}
        aria-label={t("bom.freeLine.brand")}
        maxLength={BRAND_MAX}
        value={brand}
        onChange={(event) => setBrand(event.target.value)}
      />
      <Button
        disabled={!canAdd}
        onClick={() =>
          onAdd(
            {
              itemName: name.trim(),
              itemUnit: unit.trim(),
              ...(brand.trim() ? { itemBrand: brand.trim() } : {}),
            },
            close,
          )
        }
      >
        {t("bom.freeLine.add")}
      </Button>
      <Button variant="ghost" onClick={close}>
        {tCommon("cancel")}
      </Button>
    </div>
  );
}
