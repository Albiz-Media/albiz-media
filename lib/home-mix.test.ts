import { describe, it, expect } from "vitest";
import { mixHome, followedShareFor } from "./home-mix";
const it_ = (id: number, userId: number, tags: string[] = [], type = "post", image: string | null = null) => ({ post: { id, userId, tags, type, title: null, image }, score: 100 - id, reason: undefined as string | undefined });
const ctx = (o: any = {}) => ({ followingIds: new Set<number>(), seenIds: new Set<number>(), followedShare: 0.5, exploreIds: new Set<number>(), ...o });
describe("mixHome", () => {
  it("keeps every item (nothing dropped)", () => {
    const r = Array.from({ length: 30 }, (_, i) => it_(i + 1, (i % 3) + 1));
    expect(mixHome(r, ctx()).items.length).toBe(30);
  });
  it("max 2 per author in any 10 when others are available", () => {
    const r = [...Array.from({ length: 8 }, (_, i) => it_(i + 1, 1)), ...Array.from({ length: 12 }, (_, i) => it_(i + 20, i + 10))];
    const first10 = mixHome(r, ctx()).items.slice(0, 10);
    expect(first10.filter(x => x.post.userId === 1).length).toBeLessThanOrEqual(2);
  });
  it("no more than 3 of one format in a row when alternatives exist", () => {
    const r = [...Array.from({ length: 8 }, (_, i) => it_(i + 1, i + 1, [], "post", "x.jpg")), ...Array.from({ length: 4 }, (_, i) => it_(i + 20, i + 30))];
    const items = mixHome(r, ctx()).items.slice(0, 8);
    expect(items.slice(0, 4).some(x => !x.post.image)).toBe(true);
  });
  it("mixes followed authors toward the target share", () => {
    const r = Array.from({ length: 20 }, (_, i) => it_(i + 1, i < 10 ? 100 + i : 200 + i));
    const c = ctx({ followingIds: new Set(Array.from({ length: 10 }, (_, i) => 100 + i)), followedShare: 0.5 });
    const first10 = mixHome(r, c).items.slice(0, 10);
    expect(first10.filter(x => x.post.userId < 200).length).toBe(5);
  });
  it("puts an eligible explore item in slot 10 and labels it", () => {
    const r = Array.from({ length: 15 }, (_, i) => it_(i + 1, i + 1));
    const out = mixHome(r, ctx({ exploreIds: new Set([14]) })).items;
    expect(out[9].post.id).toBe(14); expect(out[9].reason).toBeTruthy();
  });
  it("unseen first, seen after, and marks the first seen item", () => {
    const r = [it_(1, 1), it_(2, 2), it_(3, 3)];
    const m = mixHome(r, ctx({ seenIds: new Set([1]) }));
    expect(m.items.map(x => x.post.id)).toEqual([2, 3, 1]); expect(m.caughtUpId).toBe(1);
  });
  it("followed share: default 0.5, bounded 0.3–0.7", () => {
    expect(followedShareFor(2, 3)).toBe(0.5); expect(followedShareFor(100, 0)).toBe(0.7); expect(followedShareFor(0, 100)).toBe(0.3);
  });
});
