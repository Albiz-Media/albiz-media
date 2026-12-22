import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const h = vi.hoisted(() => ({ getAuthUser: vi.fn(), findMany: vi.fn(), userFindMany: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: { notification: { findMany: h.findMany }, user: { findMany: h.userFindMany } },
}));
vi.mock("@/app/lib/auth", () => ({ getAuthUser: h.getAuthUser, unauthorized: vi.fn() }));
vi.mock("@/lib/blob-storage", () => ({ blobStorageService: { resolveMediaUrl: (v: string | null) => v } }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ allowed: true })) }));
vi.mock("@/lib/realtime-publish", () => ({ publishToUser: vi.fn(), publishToUsers: vi.fn() }));

import { GET } from "./route";

const get = async (query = "") => (await GET(new NextRequest(`http://localhost/api/notifications${query}`))).json();

/** A mix of grouped and single notifications, read and unread. */
function sample(size: number) {
  const types = ["LIKE", "FOLLOW", "COMMENT", "NEW_POST", "MENTION", "LIKE_STORY", "NEW_STORY"];
  return Array.from({ length: size }, (_, i) => ({
    id: size - i,
    type: types[(i * 3) % types.length],
    postId: i % 11,
    userId: 2,
    unread: (i * 7) % 5 < 2,
  }));
}

beforeEach(() => {
  vi.clearAllMocks();
  h.getAuthUser.mockResolvedValue({ id: 1 });
  h.userFindMany.mockResolvedValue([]);
});

describe("notification badge count", () => {
  it.each([0, 1, 7, 60, 250])("matches the unread rows of the list (%i notifications)", async (size) => {
    h.findMany.mockResolvedValue(sample(size));
    const list = await get();
    const badge = await get("?count=unread");
    expect(badge).toEqual({ unread: list.filter((n: { unread: boolean }) => n.unread).length });
  });

  it("reads only what counting needs and looks up no people", async () => {
    h.findMany.mockResolvedValue(sample(20));
    await get("?count=unread");
    expect(h.findMany.mock.calls[0][0]).toMatchObject({
      where: { recipientId: 1 },
      take: 250,
      select: { id: true, type: true, postId: true, unread: true },
    });
    expect(h.userFindMany).not.toHaveBeenCalled();
  });

  it("answers zero to a visitor without reading anything", async () => {
    h.getAuthUser.mockResolvedValue(null);
    expect(await get("?count=unread")).toEqual({ unread: 0 });
    expect(await get()).toEqual([]);
    expect(h.findMany).not.toHaveBeenCalled();
  });
});
