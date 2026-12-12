import { itemQueryKeys } from "@plugins/catalog/item/constants";
import {
  getItem,
  getItems,
  resolveItemCode,
} from "@plugins/catalog/item/services/item.service";

import type { PaginatedResponse } from "@/kernel/core/types/common";
import type { Item, ResolvedItem } from "@plugins/catalog/item/types";

/** How other plugins page through the catalog items they let a user pick from. */
export function fetchItemPickerPage(params: {
  page: number;
  limit: number;
  search?: string;
}): Promise<PaginatedResponse<Item>> {
  return getItems(params);
}

/** The item whose barcode or code is exactly `value`, any case; rejects with 404 when none. */
export function resolveItemPickerCode(value: string): Promise<ResolvedItem> {
  return resolveItemCode(value);
}

/** One item as this reader may see it (the price only with the permission). */
export function fetchItemPickerItem(id: number): Promise<Item> {
  return getItem(id);
}

/** Query key of an item picker's search, under the items key so catalog edits refresh it. */
export function itemPickerQueryKey(search: string) {
  return [...itemQueryKeys.all, "picker", search] as const;
}
