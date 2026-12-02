import type {
  DiscountType,
  FeedbackChannel,
  QuotationVersionStatus,
} from "@plugins/sales/quotation/constants";

/** The request a quotation answers, as the list and detail show it. */
export interface QuotationRequestSummary {
  id: number;
  code: string;
  title: string;
  status: string;
  customerId: number;
  customerName?: string | null;
  salesOwnerId: number;
  salesOwnerName?: string | null;
}

export interface QuotationVersionSummary {
  ver: number;
  status: QuotationVersionStatus;
  total: number;
  createdAt?: string;
}

export interface QuotationListItem {
  id: number;
  code: string;
  requestId: number;
  estimateId: number;
  latestVer: number;
  updatedAt?: string;
  request: QuotationRequestSummary | null;
  /** The latest version. */
  latest: QuotationVersionSummary | null;
}

/** A material of the panel as the customer reads it; frozen when the version was created. */
export interface QuotationBomLine {
  id: number;
  itemCode: string;
  itemName: string;
  itemBrand?: string | null;
  itemUnit: string;
  quantity: number;
  /** Absent when the user may not read prices. */
  unitCost?: number | null;
  amount?: number | null;
}

export interface QuotationCostLine {
  id: number;
  category: string;
  description?: string | null;
}

/** One estimate panel with its margin and price. */
export interface QuotationLine {
  id: number;
  tag: string;
  description?: string | null;
  quantity: number;
  /** Cost of one panel, from the estimate. */
  unitCost: number;
  marginPercent: number;
  unitPrice: number;
  amount: number;
  bomLines: QuotationBomLine[];
  costLines: QuotationCostLine[];
}

export interface QuotationVersion {
  id: number;
  quotationId: number;
  ver: number;
  status: QuotationVersionStatus;
  estimateRevisionId: number;
  estimateRevision: number;
  discountType: DiscountType;
  discountValue: number;
  vatRate: number;
  subtotal: number;
  discountAmount: number;
  taxable: number;
  vatAmount: number;
  total: number;
  /** The terms printed under the table; this version's own copy. */
  terms: string[];
  createdBy?: number | null;
  /** Who last edited the price or the terms. */
  lastEditedBy?: number | null;
  createdAt?: string;
  decidedBy?: number | null;
  decidedAt?: string | null;
  /** The reason of a rejection or a cancellation. */
  decisionReason?: string | null;
  lines: QuotationLine[];
}

/** A quotation with the version asked for (the latest by default) and the version list. */
export interface QuotationDetail extends Omit<
  QuotationListItem,
  "request" | "latest"
> {
  request: QuotationRequestSummary;
  versions: QuotationVersionSummary[];
  current: QuotationVersion;
  /** The newest version is a draft built on a superseded estimate revision. */
  estimateStale?: boolean;
}

export interface QuotationListParams {
  page?: number;
  limit?: number;
  search?: string;
  status?: QuotationVersionStatus;
  code?: string;
  customerId?: number;
  requestId?: number;
}

export interface CreateQuotationDto {
  requestId: number;
  estimateRevisionId?: number;
}

export interface UpdateQuotationPricingDto {
  lines?: Array<{ lineId: number; marginPercent: number }>;
  discountType?: DiscountType;
  discountValue?: number;
  vatRate?: number;
  terms?: string[];
}

/** One answer of the customer, as the feedback log lists it. */
export interface QuotationFeedback {
  id: number;
  quotationId: number;
  /** `YYYY-MM-DD`. */
  feedbackDate: string;
  channel: FeedbackChannel;
  content: string;
  createdBy?: number | null;
  createdByName?: string | null;
  createdAt?: string;
}

export interface CreateQuotationFeedbackDto {
  feedbackDate: string;
  channel: FeedbackChannel;
  content: string;
}
