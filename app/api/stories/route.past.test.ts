import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const h = vi.hoisted(() => ({ getAuthUser: vi.fn(), findMany: vi.fn() }));
vi.mock("@/app/lib/auth", () => ({ getAuthUser: h.getAuthUser, unauthorized: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { story: { findMany: h.findMany } } }));
vi.mock("@/lib/blob-storage", () => ({ blobStorageService: { resolveMediaUrl: (v: string) => v } }));

import { GET } from "./route";

const list = (query: string) => GET(new NextRequest(`https://app.test/api/stories?${query}`));

describe("GET /api/stories?status=past", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.findMany.mockResolvedValue([]);
  });

  it.each([null, { id: 2, role: "ADMIN" }])("gives nothing to anyone but the owner", async user => {
    h.getAuthUser.mockResolvedValue(user);
    expect(await (await list("userId=1&status=past")).json()).toEqual({ storyUsers: [] });
    expect(h.findMany).not.toHaveBeenCalled();
  });

  it("asks only for the owner's archived and expired stories, newest first", async () => {
    h.getAuthUser.mockResolvedValue({ id: 1, role: "NORMAL" });
    await list("userId=1&status=past");
    const { where, orderBy } = h.findMany.mock.calls[0][0];
    expect(where.userId).toBe(1);
    expect(where.OR).toEqual([{ status: "archived" }, { status: "published", expiresAt: { lte: expect.any(Date) } }]);
    expect(orderBy).toEqual({ createdAt: "desc" });
  });

  it("leaves the live list as it was", async () => {
    h.getAuthUser.mockResolvedValue({ id: 1, role: "NORMAL" });
    await list("userId=1");
    const { where, orderBy } = h.findMany.mock.calls[0][0];
    expect(where).toEqual({ status: "published", expiresAt: { gt: expect.any(Date) }, userId: 1 });
    expect(orderBy).toEqual({ createdAt: "asc" });
  });
});
