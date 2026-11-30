import { beforeEach, describe, expect, it } from "vitest";

import {
  stashRequestDraft,
  takeRequestDraft,
} from "@plugins/sales/request/utils/request-draft-handoff";

const seed = {
  customerId: 7,
  customerLabel: "KH_0001 — Hòa Bình",
  projectId: 9,
};

describe("request draft handoff", () => {
  beforeEach(() => window.sessionStorage.clear());

  it("hands the seed over once", () => {
    stashRequestDraft(seed);
    expect(takeRequestDraft()).toEqual(seed);
    expect(takeRequestDraft()).toBeNull();
  });

  it("ignores a seed that is not shaped like one", () => {
    window.sessionStorage.setItem("request:create-draft", '{"customerId":"x"}');
    expect(takeRequestDraft()).toBeNull();
  });
});
