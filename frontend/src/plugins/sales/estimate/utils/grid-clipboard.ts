import {
  BOM_QUANTITY_DECIMALS,
  ESTIMATE_BOM_QUANTITY_MAX,
} from "@plugins/sales/estimate/constants";

/**
 * Splits clipboard text from Excel or Google Sheets into rows of cells: tabs between cells,
 * line breaks between rows, and a cell wrapped in double quotes may hold tabs, line breaks and
 * `""` for a quote. The empty line a spreadsheet appends after the last row is dropped.
 */
export function parseTsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"' && cell === "") {
      quoted = true;
    } else if (char === "\t") {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  // The last row has no line break after it; a trailing break leaves nothing to add.
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** The text for the clipboard: cells holding a tab, line break or quote are quoted. */
export function toTsv(rows: ReadonlyArray<readonly string[]>): string {
  const escape = (cell: string) =>
    /[\t\r\n"]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;
  return rows.map((row) => row.map(escape).join("\t")).join("\n");
}

/**
 * A quantity as typed in Vietnamese or English: "1,5" is 1.5; "1.500,5" is 1500.5; "1.500"
 * (a dot and exactly three digits) is 1500, the thousands separator. Returns `null` for what
 * the server would refuse: not a number, zero or less, over the cap, or too many decimals.
 */
export function parseQuantity(raw: string): number | null {
  const text = raw.replace(/[\s\u00a0]/g, "");
  if (text === "") return null;

  let canonical: string;
  if (text.includes(",")) {
    // The comma is the decimal mark; any dots before it must group thousands ("1.5,5" is no number).
    if (text.indexOf(",") !== text.lastIndexOf(",")) return null;
    const [whole] = text.split(",");
    if (!/^(\d+|\d{1,3}(\.\d{3})+)$/.test(whole)) return null;
    canonical = text.replaceAll(".", "").replace(",", ".");
  } else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(text)) {
    canonical = text.replaceAll(".", "");
  } else {
    canonical = text;
  }

  return parseCanonicalQuantity(canonical);
}

/**
 * A quantity already in its stored form ("1500.5", a dot as decimal mark): what a draft holds.
 * The same limits as `parseQuantity`, without reading a dot as a thousands separator.
 */
export function parseCanonicalQuantity(canonical: string): number | null {
  const pattern = new RegExp(
    String.raw`^\d+(\.\d{1,${BOM_QUANTITY_DECIMALS}})?$`,
  );
  if (!pattern.test(canonical)) {
    return null;
  }
  const value = Number(canonical);
  if (!(value > 0) || value > ESTIMATE_BOM_QUANTITY_MAX) {
    return null;
  }
  return value;
}

/** A quantity for the clipboard, with the decimal comma a Vietnamese spreadsheet expects. */
export function quantityToClipboard(value: string | number): string {
  return String(value).replace(".", ",");
}
