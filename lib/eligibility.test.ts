import { describe, it, expect, vi, beforeEach } from "vitest";

const queryRaw = vi.fn();
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: (...a: unknown[]) => queryRaw(...a) } }));

import { buildExcludedAuthorIds, getExcludedAuthorIds } from "./eligibility";

beforeEach(() => queryRaw.mockReset());

describe("buildExcludedAuthorIds", () => {
  it("always includes the viewer and merges all sets", () => {
    const s = buildExcludedAuthorIds(1, new Set([2]), [3, 2]);
    expect([...s].sort()).toEqual([1, 2, 3]);
  });
});

describe("getExcludedAuthorIds", () => {
  it("merges blocks (both directions) and mutes", async () => {
    queryRaw.mockResolvedValueOnce([{ uid: 5 }, { uid: 6 }]).mockResolvedValueOnce([{ uid: 7 }]);
    expect([...(await getExcludedAuthorIds(1))].sort()).toEqual([1, 5, 6, 7]);
  });
  it("fails closed: rejects when a lookup fails", async () => {
    queryRaw.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error("db down"));
    let err: unknown = null;
    try { await getExcludedAuthorIds(1); } catch (e) { err = e; }
    expect(err).toBeInstanceOf(Error);
  });
});
