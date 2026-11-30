/** What the request form starts with when another screen sends the user here to create one. */
export interface RequestDraftSeed {
  customerId: number;
  /** The text the customer picker shows, because its list is not loaded yet. */
  customerLabel: string;
  projectId: number;
}

const STORAGE_KEY = "request:create-draft";

/** Leaves the seed for the request list to pick up; storage may be blocked, then nothing is sent. */
export function stashRequestDraft(seed: RequestDraftSeed): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
  } catch {
    // The user simply lands on an empty form.
  }
}

/** Reads the seed once; a second call, or a reload, finds nothing. */
export function takeRequestDraft(): RequestDraftSeed | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(STORAGE_KEY);
    const seed = JSON.parse(raw) as Partial<RequestDraftSeed>;
    return Number.isInteger(seed.customerId) &&
      Number.isInteger(seed.projectId) &&
      typeof seed.customerLabel === "string"
      ? (seed as RequestDraftSeed)
      : null;
  } catch {
    return null;
  }
}
