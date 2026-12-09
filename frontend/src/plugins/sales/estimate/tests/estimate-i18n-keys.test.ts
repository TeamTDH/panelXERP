import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { CELL_COLOR_LABEL } from "@plugins/sales/estimate/utils/cell-colors";

/** The raw text of a translation file: the parsed object has already lost any repeated key. */
const textOf = (language: "vi" | "en") =>
  readFileSync(
    join(process.cwd(), "src/kernel/langs", language, "estimate.json"),
    "utf8",
  );
const viEstimateText = textOf("vi");
const enEstimateText = textOf("en");

/**
 * The keys that appear twice inside one object. `JSON.parse` keeps the last of them without a
 * word, so a second `"code"` silently replaces the first one (it once turned a column header into
 * a raw key); this reads the text itself.
 */
function duplicateKeys(text: string): string[] {
  const found: string[] = [];
  const stack: Array<{ keys: Set<string>; path: string }> = [];
  let index = 0;
  let pending: string | null = null;
  const readString = (): string => {
    let value = "";
    index += 1;
    while (text[index] !== '"') {
      if (text[index] === "\\") index += 1;
      value += text[index];
      index += 1;
    }
    index += 1;
    return value;
  };
  while (index < text.length) {
    const char = text[index];
    if (char === '"') {
      const value = readString();
      // A string followed by a colon is a key; anything else is a value.
      let look = index;
      while (/\s/.test(text[look])) look += 1;
      if (text[look] === ":" && stack.length > 0) {
        const top = stack[stack.length - 1];
        const full = top.path ? `${top.path}.${value}` : value;
        if (top.keys.has(value)) found.push(full);
        top.keys.add(value);
        pending = value;
      }
      continue;
    }
    if (char === "{") {
      const parent = stack[stack.length - 1];
      let path = "";
      if (parent) {
        path = parent.path ? `${parent.path}.${pending}` : String(pending);
      }
      stack.push({ keys: new Set(), path });
    } else if (char === "}") {
      stack.pop();
    }
    index += 1;
  }
  return found;
}

/** Every key path of the parsed text, e.g. `bom.paste.invalidCells`. */
function keyPaths(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) return [prefix];
  return Object.entries(value).flatMap(([key, child]) =>
    keyPaths(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe("duplicateKeys", () => {
  it("finds a key repeated in one object and ignores the same name in two objects", () => {
    expect(duplicateKeys('{"a": 1, "b": {"a": 2}, "a": 3}')).toEqual(["a"]);
    expect(duplicateKeys('{"a": {"x": 1}, "b": {"x": 2}}')).toEqual([]);
    expect(duplicateKeys('{"bom": {"code": "Mã", "code": {"x": 1}}}')).toEqual([
      "bom.code",
    ]);
  });
});

describe("estimate translations", () => {
  it("has no key twice in one object, in either language", () => {
    expect(duplicateKeys(viEstimateText)).toEqual([]);
    expect(duplicateKeys(enEstimateText)).toEqual([]);
  });

  it("has the same keys in vi and en", () => {
    const vi = keyPaths(JSON.parse(viEstimateText)).sort();
    const en = keyPaths(JSON.parse(enEstimateText)).sort();
    expect(vi.filter((key) => !en.includes(key))).toEqual([]);
    expect(en.filter((key) => !vi.includes(key))).toEqual([]);
  });

  it("names every cell color in both languages", () => {
    for (const text of [viEstimateText, enEstimateText]) {
      const keys = keyPaths(JSON.parse(text));
      for (const label of Object.values(CELL_COLOR_LABEL)) {
        expect(keys).toContain(label);
      }
    }
  });
});
