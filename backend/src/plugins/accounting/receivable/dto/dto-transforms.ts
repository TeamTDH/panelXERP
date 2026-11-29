/** A JSON `null` means "not sent", so an optional field treats it like an absent one. */
export const nullAsAbsent = ({ value }: { value: unknown }) =>
  value === null ? undefined : value;

export const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
