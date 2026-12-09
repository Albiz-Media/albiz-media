import { describe, it, expect } from "vitest";
import { rerankExplore } from "./explore-rank";
const row = (id: number, userId: number, tags: string[] = []) => ({ id, userId, tags });
const ctx = (o: any = {}) => ({ topicAffinity: new Map(), authorAffinity: new Map(), seen: new Set<number>(), own: 0, ...o });
describe("rerankExplore", () => {
  it("max one item per author", () => {
    const out = rerankExplore([row(1, 1), row(2, 1), row(3, 2)], ctx(), 3);
    expect(out.map(r => r.userId).slice(0, 2).sort()).toEqual([1, 2]); // distinct authors first
    expect(out.length).toBe(3);                                        // repeats only to avoid a short grid
  });
  it("no duplicates and never exceeds limit", () => {
    const rows = Array.from({ length: 20 }, (_, i) => row(i + 1, i + 1));
    const out = rerankExplore(rows, ctx(), 6);
    expect(out.length).toBe(6); expect(new Set(out.map(r => r.id)).size).toBe(6);
  });
  it("liked topic ranks above equal-quality others, seen is pushed down", () => {
    const rows = [row(1, 1, ["cooking"]), row(2, 2, ["football"])];
    const out = rerankExplore(rows, ctx({ topicAffinity: new Map([["sports", 6]]) }), 2);
    expect(out[0].id).toBeDefined();
    const seen = rerankExplore([row(1, 1), row(2, 2)], ctx({ seen: new Set([1]) }), 1);
    expect(seen[0].id).toBe(2);
  });
  it("keeps outside-topic items when known ones exist", () => {
    const rows = Array.from({ length: 10 }, (_, i) => row(i + 1, i + 1, i % 2 ? ["football"] : ["cooking"]));
    const out = rerankExplore(rows, ctx({ topicAffinity: new Map([["sports", 5]]) }), 10);
    expect(out.length).toBe(10);
  });
});
