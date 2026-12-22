import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: vi.fn() } }));

import { prisma } from "@/lib/prisma";
import {
  ANONYMOUS_VIEWER,
  canViewPost,
  dropHiddenPosts,
  readVisibilityInput,
  viewerFromUser,
  visiblePostsSql,
  visiblePostsWhere,
} from "./post-visibility";

const normal = viewerFromUser({ id: 7, role: "NORMAL" });
const circle = viewerFromUser({ id: 8, role: "CIRCLE" });
const admin = viewerFromUser({ id: 9, role: "ADMIN" });

describe("canViewPost", () => {
  it("everyone sees public posts", () => {
    for (const v of [ANONYMOUS_VIEWER, normal, circle, admin]) {
      expect(canViewPost(v, { userId: 1, visibility: "public" })).toBe(true);
      expect(canViewPost(v, { userId: 1, visibility: null })).toBe(true);
    }
  });
  it("Circle-only posts: Circle members, admins and the author", () => {
    const post = { userId: 7, visibility: "circle" };
    expect(canViewPost(ANONYMOUS_VIEWER, post)).toBe(false);
    expect(canViewPost(viewerFromUser({ id: 5, role: "NORMAL" }), post)).toBe(false);
    expect(canViewPost(viewerFromUser({ id: 5, role: "AUTHOR" }), post)).toBe(false);
    expect(canViewPost(circle, post)).toBe(true);
    expect(canViewPost(admin, post)).toBe(true);
    expect(canViewPost(normal, post)).toBe(true); // the author, even after losing Circle
  });
});

describe("filters", () => {
  it("Prisma filter", () => {
    expect(visiblePostsWhere(circle)).toEqual({});
    expect(visiblePostsWhere(ANONYMOUS_VIEWER)).toEqual({ visibility: "public" });
    expect(visiblePostsWhere(normal)).toEqual({ OR: [{ visibility: "public" }, { userId: 7 }] });
  });
  it("SQL filter", () => {
    expect(visiblePostsSql(admin).sql).toBe("");
    expect(visiblePostsSql(ANONYMOUS_VIEWER).sql).toContain("p.visibility = 'public'");
    const own = visiblePostsSql(normal, '"Post"');
    expect(own.sql).toContain('"Post"."userId" = ?');
    expect(own.values).toEqual([7]);
    expect(() => visiblePostsSql(normal, "p; DROP")).toThrow();
  });
  it("input", () => {
    expect(readVisibilityInput(undefined)).toEqual({ ok: true, visibility: undefined });
    expect(readVisibilityInput("circle")).toEqual({ ok: true, visibility: "circle" });
    expect(readVisibilityInput("friends").ok).toBe(false);
  });
});

describe("dropHiddenPosts", () => {
  it("removes Circle-only posts by others and keeps order", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValueOnce([{ id: 2, userId: 1 }, { id: 4, userId: 7 }] as never);
    const out = await dropHiddenPosts(normal, [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }]);
    expect(out.map((p) => p.id)).toEqual([1, 3, 4]);
  });
  it("asks nothing for Circle members", async () => {
    vi.mocked(prisma.$queryRaw).mockClear();
    const items = [{ id: 1 }];
    expect(await dropHiddenPosts(circle, items)).toBe(items);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });
});
