import { describe, it, expect, vi } from "vitest";
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/eligibility", () => ({ getHiddenAuthorIds: vi.fn() }));

import { encodeSessionCursor, parseCursor, slicePage, isCursorFresh, CURSOR_VALID_MS } from "./feed-session";

const CHAIN = "123e4567-e89b-42d3-a456-426614174000";

describe("parseCursor", () => {
  it("treats empty / 0 / garbage as a first page", () => {
    expect(parseCursor(null)).toEqual({ kind: "none" });
    expect(parseCursor("")).toEqual({ kind: "none" });
    expect(parseCursor("0")).toEqual({ kind: "none" });
    expect(parseCursor("%%%not-a-cursor")).toEqual({ kind: "none" });
  });
  it("recognises legacy integer and {o,t} cursors", () => {
    expect(parseCursor("20")).toEqual({ kind: "legacy", offset: 20 });
    const legacy = Buffer.from(JSON.stringify({ o: 40, t: 1 })).toString("base64url");
    expect(parseCursor(legacy)).toEqual({ kind: "legacy", offset: 40 });
  });
  it("round-trips a session cursor", () => {
    const c = { c: CHAIN, s: 2, o: 20, t: 1700000000 };
    expect(parseCursor(encodeSessionCursor(c))).toEqual({ kind: "session", cursor: c });
  });
  it("rejects a session cursor with a bad chain id", () => {
    const bad = Buffer.from(JSON.stringify({ c: "x", s: 1, o: 0, t: 1 })).toString("base64url");
    expect(parseCursor(bad).kind).not.toBe("session");
  });
});

describe("slicePage", () => {
  const all = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  it("pages through a whole snapshot exactly once", () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const got: number[] = [];
    let off = 0, guard = 0;
    for (;;) {
      const p = slicePage(items, off, 4, all);
      got.push(...p.ids);
      off = p.nextOffset;
      if (p.exhausted || ++guard > 10) break;
    }
    expect(got).toEqual(items);
  });
  it("skips ineligible ids and fills from further down", () => {
    const p = slicePage([1, 2, 3, 4, 5, 6], 0, 3, new Set([1, 3, 4, 5, 6]));
    expect(p.ids).toEqual([1, 3, 4]);
    expect(p.nextOffset).toBe(4);
  });
  it("returns an empty exhausted page when everything is ineligible", () => {
    const p = slicePage([1, 2, 3], 0, 3, new Set());
    expect(p.ids).toEqual([]);
    expect(p.exhausted).toBe(true);
  });
  it("never returns duplicates even if the snapshot has some", () => {
    expect(slicePage([1, 1, 2, 2, 3], 0, 5, all).ids).toEqual([1, 2, 3]);
  });
  it("handles an offset past the end", () => {
    expect(slicePage([1, 2], 10, 5, all)).toEqual({ ids: [], nextOffset: 10, exhausted: true });
  });
});

describe("isCursorFresh", () => {
  it("accepts recent and rejects old cursors", () => {
    const now = 1_700_000_000_000;
    expect(isCursorFresh(now / 1000 - 60, now)).toBe(true);
    expect(isCursorFresh(now / 1000 - (CURSOR_VALID_MS / 1000 + 5), now)).toBe(false);
  });
});
