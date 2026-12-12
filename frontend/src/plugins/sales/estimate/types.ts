import type {
  CostCategory,
  EstimateListStatus,
  RevisionStatus,
} from "@plugins/sales/estimate/constants";

/** The request an estimate answers, as the list and detail show it. */
export interface EstimateRequestSummary {
  id: number;
  code: string;
  title: string;
  status: string;
  customerName?: string | null;
  salesOwnerId: number;
  salesOwnerName?: string | null;
  assignedEngineerId?: number | null;
  assignedEngineerName?: string | null;
}

export interface EstimateListItem {
  id: number;
  code: string;
  requestId: number;
  status: EstimateListStatus;
  latestRevision: number;
  /** When sales completed the pricing of the latest revision; null while it awaits pricing. */
  latestPricedAt?: string | null;
  /** Absent for an actor without `reference_price:read`; so is every money field below. */
  total?: number;
  updatedAt?: string;
  request: EstimateRequestSummary | null;
}

export interface EstimateBomLine {
  id: number;
  /** Null for a free-hand line: a material typed in that is not in the catalog. */
  itemId: number | null;
  /** Empty for a free-hand line. */
  itemCode: string;
  itemName: string;
  itemBrand?: string | null;
  itemUnit: string;
  quantity: number;
  unitCost?: number;
  amount?: number;
  note?: string | null;
  /** True when an AI run chose the line; the engineer checks it with `isVerified`. */
  isAiGenerated?: boolean;
  /** 0..1; null for a manual line. */
  aiConfidence?: number | null;
  aiNote?: string | null;
  isVerified?: boolean;
  /** Colors given to cells of the line, `{ column: color }`; absent on a line not yet saved. */
  cellColors?: Record<string, string>;
  /** Who reviewed the line and when; null or absent until someone does. */
  reviewedBy?: number | null;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
}

export interface EstimateCostLine {
  id: number;
  category: CostCategory;
  description?: string | null;
  /** The cost of ONE panel. */
  amount: number;
}

export interface EstimatePanel {
  id: number;
  tag: string;
  description?: string | null;
  quantity: number;
  isAiGenerated?: boolean;
  aiNote?: string | null;
  /** Cost of one panel. */
  unitCost?: number;
  /** `unitCost × quantity`. */
  total?: number;
  bomLines: EstimateBomLine[];
  /** The whole array is absent without `reference_price:read`. */
  costLines?: EstimateCostLine[];
}

export interface EstimateRevision {
  id: number;
  estimateId: number;
  revision: number;
  status: RevisionStatus;
  total?: number;
  submittedAt?: string | null;
  submittedBy?: number | null;
  /** Set once sales completes the pricing; a submitted revision without it awaits pricing. */
  pricedAt?: string | null;
  pricedBy?: number | null;
  /** AI lines the engineer has not verified yet; submitting is allowed regardless. */
  unverifiedAiCount?: number;
  createdAt?: string;
  /** Moves on every edit; sent back as `baseUpdatedAt` when the draft is saved in bulk. */
  updatedAt?: string;
  panels: EstimatePanel[];
}

export interface EstimateRevisionSummary {
  revision: number;
  status: RevisionStatus;
  total?: number;
  submittedAt?: string | null;
}

/** An estimate with the revision asked for (the latest by default) and the revision list. */
export interface EstimateDetail extends Omit<EstimateListItem, "request"> {
  request: EstimateRequestSummary;
  revisions: EstimateRevisionSummary[];
  current: EstimateRevision;
}

export interface EstimateListParams {
  page?: number;
  limit?: number;
  search?: string;
  status?: EstimateListStatus;
  requestId?: number;
  assignedEngineerId?: number;
}

export interface CreatePanelDto {
  tag: string;
  description?: string | null;
  quantity: number;
}
export type UpdatePanelDto = Partial<CreatePanelDto>;

/** A catalog line sends `itemId`; a free-hand line sends `itemName` and `itemUnit` instead. */
export interface CreateBomLineDto {
  itemId?: number;
  itemName?: string;
  itemUnit?: string;
  itemBrand?: string | null;
  quantity: number;
  note?: string | null;
}
/** The item of a line is fixed. */
export type UpdateBomLineDto = Partial<
  Pick<CreateBomLineDto, "quantity" | "note">
>;

/** The unit cost sales sets on a BOM line while the submitted revision awaits pricing. */
export interface PriceBomLineDto {
  unitCost: number;
}

/** The unit costs sales typed for a revision, saved in one request. */
export interface BulkUnitCostsDto {
  /** Either list may be left out; together they carry 1 to 1000 entries. */
  items?: Array<{ lineId: number; unitCost: number }>;
  costLines?: Array<{ lineId: number; amount: number }>;
}

export interface CreateCostLineDto {
  category: CostCategory;
  description?: string | null;
  amount: number;
}
export type UpdateCostLineDto = Partial<CreateCostLineDto>;

/** A free-hand material waiting for purchasing to create it in the catalog. Carries no money. */
export interface NotInCatalogLine {
  id: number;
  itemName: string;
  itemBrand: string | null;
  itemUnit: string;
  quantity: number;
  estimateId: number;
  estimateCode: string;
  requestCode: string;
}

/** One request of the grid's Save: the changes of every panel, from the revision as loaded. */
export interface LineReviewDto {
  reviewed: boolean;
  /** The `updatedAt` of the revision on screen; the server refuses a stale one. */
  baseUpdatedAt: string;
}

export interface BulkBomLinesDto {
  /** The revision's `updatedAt` the draft was made from; a newer one answers 409. */
  baseUpdatedAt: string;
  /** Every list is optional: a save may carry only deletions or only panel quantities. */
  panels?: Array<{ id: number; quantity: number }>;
  delete?: number[];
  update?: Array<{
    id: number;
    panelId: number;
    quantity?: number;
    note?: string | null;
    /** Relinks the line to this catalog item; sent alone, without the three texts. */
    itemId?: number;
    /** A free line's own texts; the server refuses them on a line that has an item. */
    itemName?: string;
    itemBrand?: string | null;
    itemUnit?: string;
  }>;
  create?: Array<
    {
      panelId: number;
      quantity: number;
      note?: string | null;
    } & (
      | { itemId: number }
      | { itemName: string; itemUnit: string; itemBrand?: string | null }
    )
  >;
}
