import { describe, it, expect, vi } from "vitest";
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { formatCount, recountFollowCounts } from "./follow-counts";

describe("formatCount", () => {
  it("matches the app's counter style", () => {
    expect(formatCount(0)).toBe("0");
    expect(formatCount(999)).toBe("999");
    expect(formatCount(1000)).toBe("1k");
    expect(formatCount(1234)).toBe("1.2k");
    expect(formatCount(2_500_000)).toBe("2.5M");
    expect(formatCount(-3)).toBe("0");
  });
});

describe("recountFollowCounts", () => {
  it("stores the real counts for each user, de-duplicating ids", async () => {
    const executed: any[][] = [];
    const db: any = {
      $queryRaw: vi.fn().mockResolvedValue([{ id: 1, followers: 1500, following: 3 }, { id: 2, followers: 0, following: 0 }]),
      $executeRaw: vi.fn((...a: any[]) => { executed.push(a); return Promise.resolve(1); }),
    };
    const n = await recountFollowCounts([1, 2, 2, -5, 0], db);
    expect(n).toBe(2);
    expect(executed).toHaveLength(2);
    expect(executed[0].slice(1)).toEqual([1500, "1.5k", 3, "3", 1]);
  });
  it("does nothing for an empty or invalid list", async () => {
    const db: any = { $queryRaw: vi.fn(), $executeRaw: vi.fn() };
    expect(await recountFollowCounts([], db)).toBe(0);
    expect(db.$queryRaw).not.toHaveBeenCalled();
  });
});
