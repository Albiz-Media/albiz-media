import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const {
  getAuthUserMock,
  threadFindUniqueMock,
  messageFindManyMock,
  sendToSocialPlatformMock,
  saveSocialMessageMock,
} = vi.hoisted(() => ({
  getAuthUserMock: vi.fn(),
  threadFindUniqueMock: vi.fn(),
  messageFindManyMock: vi.fn(),
  sendToSocialPlatformMock: vi.fn(),
  saveSocialMessageMock: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    socialThread: { findUnique: threadFindUniqueMock },
    socialMessage: { findMany: messageFindManyMock },
  },
}));
vi.mock("@/app/lib/auth", () => ({
  getAuthUser: getAuthUserMock,
  unauthorized: () => Response.json({ error: "Unauthorized" }, { status: 401 }),
}));
vi.mock("@/lib/social-sync", () => ({
  saveSocialMessage: saveSocialMessageMock,
  sendToSocialPlatform: sendToSocialPlatformMock,
}));
vi.mock("@/lib/blob-storage", () => ({ blobStorageService: { resolveMediaUrl: (v: string | null) => v } }));

import { GET, POST } from "@/app/api/social/threads/[id]/messages/route";

function getReq() {
  return new NextRequest("https://albizmedia.com/api/social/threads/1/messages", { method: "GET" });
}
function postReq(body: unknown) {
  return new NextRequest("https://albizmedia.com/api/social/threads/1/messages", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}
function params() {
  return { params: Promise.resolve({ id: "1" }) };
}

describe("GET /api/social/threads/[id]/messages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAuthUserMock.mockResolvedValue({ id: 7, role: "NORMAL" });
  });

  it("returns 401 when there is no authenticated session", async () => {
    getAuthUserMock.mockResolvedValue(null);
    const res = await GET(getReq(), params());
    expect(res.status).toBe(401);
    expect(threadFindUniqueMock).not.toHaveBeenCalled();
  });

  it("returns 404 when the thread belongs to a different user", async () => {
    threadFindUniqueMock.mockResolvedValue({ id: 1, connection: { userId: 999 } });
    const res = await GET(getReq(), params());
    expect(res.status).toBe(404);
    expect(messageFindManyMock).not.toHaveBeenCalled();
  });

  it("returns 404 when the thread does not exist", async () => {
    threadFindUniqueMock.mockResolvedValue(null);
    const res = await GET(getReq(), params());
    expect(res.status).toBe(404);
  });

  it("returns the thread's messages when it belongs to the session user", async () => {
    threadFindUniqueMock.mockResolvedValue({ id: 1, connection: { userId: 7 } });
    messageFindManyMock.mockResolvedValue([{ id: 1, text: "hi", attachmentUrl: null }]);
    const res = await GET(getReq(), params());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.messages).toHaveLength(1);
  });
});

describe("POST /api/social/threads/[id]/messages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAuthUserMock.mockResolvedValue({ id: 7, role: "NORMAL" });
    sendToSocialPlatformMock.mockResolvedValue({ sent: true, externalId: "ext-1" });
  });

  it("returns 401 when there is no authenticated session", async () => {
    getAuthUserMock.mockResolvedValue(null);
    const res = await POST(postReq({ text: "hello" }), params());
    expect(res.status).toBe(401);
    expect(threadFindUniqueMock).not.toHaveBeenCalled();
  });

  it("returns 400 when text is missing", async () => {
    const res = await POST(postReq({}), params());
    expect(res.status).toBe(400);
  });

  it("returns 404 when the thread does not exist", async () => {
    threadFindUniqueMock.mockResolvedValue(null);
    const res = await POST(postReq({ text: "hello" }), params());
    expect(res.status).toBe(404);
    expect(sendToSocialPlatformMock).not.toHaveBeenCalled();
  });

  it("returns 404 and does not send when the thread belongs to a different user", async () => {
    // Regression coverage for the fix: previously this would actually send an
    // outbound DM through someone else's connected social account.
    threadFindUniqueMock.mockResolvedValue({
      id: 1,
      platform: "twitter",
      externalUserId: "ext-user",
      connection: { id: 1, userId: 999, platform: "twitter" },
    });
    const res = await POST(postReq({ text: "hello" }), params());
    expect(res.status).toBe(404);
    expect(sendToSocialPlatformMock).not.toHaveBeenCalled();
    expect(saveSocialMessageMock).not.toHaveBeenCalled();
  });

  it("sends and saves the message when the thread belongs to the session user", async () => {
    threadFindUniqueMock.mockResolvedValue({
      id: 1,
      platform: "twitter",
      externalUserId: "ext-user",
      connection: { id: 1, userId: 7, platform: "twitter" },
    });
    const res = await POST(postReq({ text: "hello" }), params());
    expect(res.status).toBe(200);
    expect(sendToSocialPlatformMock).toHaveBeenCalledWith(
      { id: 1, userId: 7, platform: "twitter" },
      "ext-user",
      "hello"
    );
    expect(saveSocialMessageMock).toHaveBeenCalled();
  });
});
