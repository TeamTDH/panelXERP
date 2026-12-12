/** The first version keeps the stored code; version n is shown as revision n - 1. */
export function formatRevisionCode(code: string, ver: number): string {
  return ver > 1 ? `${code}-R${ver - 1}` : code;
}
