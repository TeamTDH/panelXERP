/** The first version keeps the stored code; version n is shown as revision n - 1. */
export function formatRevisionCode(code: string, ver: number): string {
  return ver > 1 ? `${code}-R${ver - 1}` : code;
}

/**
 * A typed `…/BG-R1` searches for `…/BG`, the only form stored. Anchored on the quotation code
 * ending so a tag such as `MSB-R2` is left as typed.
 */
export function stripRevisionSuffix(text: string): string {
  return text.replace(/(BG)-R\d+$/i, '$1');
}
