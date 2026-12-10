import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const {
  getAuthUserMock,
  connectionFindManyMock,
  threadFindManyMock,
  threadFindUniqueMock,
  threadUpdateMock,
  messageUpdateManyMock,
} = vi.hoisted(() => ({
  getAuthUserMock: vi.fn(),
  connectionFindManyMock: vi.fn(),
  threadFindManyMock: vi.fn(),
  threadFindUniqueMock: vi.fn(),
  threadUpdateMock: vi.fn(),
  messageUpdateManyMock: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    socialConnection: { findMany: connectionFindManyMock },
    socialThread: {
      findMany: threadFindManyMock,
      findUnique: threadFindUniqueMock,
      update: threadUpdateMock,
    },
    socialMessage: { updateMany: messageUpdateManyMock },
  },
}));
vi.mock("@/app/lib/auth", () => ({
  getAuthUser: getAuthUserMock,
  unauthorized: () => Response.json({ error: "Unauthorized" }, { status: 401 }),
}));
vi.mock("@/lib/social-sync", () => ({ syncTwitterMessages: vi.fn() }));
vi.mock("@/lib/blob-storage", () => ({ blobStorageService: { resolveMediaUrl: (v: string | null) => v } }));

import { GET, POST } from "@/app/api/social/threads/route";

function getReq(qs = "") {
  return new NextRequest(`https://albizmedia.com/api/social/threads${qs}`, { method: "GET" });
}
function postReq(body: unknown) {
  return new NextRequest("https://albizmedia.com/api/social/threads", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("GET /api/social/threads", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAuthUserMock.mockResolvedValue({ id: 7, role: "NORMAL" });
    threadFindManyMock.mockResolvedValue([]);
  });

  it("returns 401 when there is no authenticated session", async () => {
    getAuthUserMock.mockResolvedValue(null);
    const res = await GET(getReq());
    expect(res.status).toBe(401);
    expect(threadFindManyMock).not.toHaveBeenCalled();
  });

  it("ignores a userId query param and scopes strictly to the session user", async () => {
    // A caller trying to read someone else's inbox by passing ?userId=1 —
    // regression coverage for the fix: this must not leak another user's threads.
    const res = await GET(getReq("?userId=1"));
    expect(res.status).toBe(200);
    expect(threadFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ connection: expect.objectContaining({ userId: 7 }) }),
      })
    );
  });

  it("scopes to the session user even with no query params at all", async () => {
    await GET(getReq());
    expect(threadFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ connection: expect.objectContaining({ userId: 7 }) }),
      })
    );
  });
});

describe("POST /api/social/threads (mark thread read)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAuthUserMock.mockResolvedValue({ id: 7, role: "NORMAL" });
  });

  it("returns 401 when there is no authenticated session", async () => {
    getAuthUserMock.mockResolvedValue(null);
    const res = await POST(postReq({ threadId: 1 }));
    expect(res.status).toBe(401);
    expect(threadFindUniqueMock).not.toHaveBeenCalled();
  });

  it("returns 404 when the thread belongs to a different user", async () => {
    threadFindUniqueMock.mockResolvedValue({ id: 1, connection: { userId: 999 } });
    const res = await POST(postReq({ threadId: 1 }));
    expect(res.status).toBe(404);
    expect(threadUpdateMock).not.toHaveBeenCalled();
    expect(messageUpdateManyMock).not.toHaveBeenCalled();
  });

  it("returns 404 when the thread does not exist", async () => {
    threadFindUniqueMock.mockResolvedValue(null);
    const res = await POST(postReq({ threadId: 999 }));
    expect(res.status).toBe(404);
  });

  it("marks the thread read when it belongs to the session user", async () => {
    threadFindUniqueMock.mockResolvedValue({ id: 1, connection: { userId: 7 } });
    const res = await POST(postReq({ threadId: 1 }));
    expect(res.status).toBe(200);
    expect(threadUpdateMock).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { unreadCount: 0 },
    });
    expect(messageUpdateManyMock).toHaveBeenCalledWith({
      where: { threadId: 1 },
      data: { read: true },
    });
  });
});
