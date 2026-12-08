import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { shortFindUnique, shortUpdate, shortDelete } = vi.hoisted(() => ({
  shortFindUnique: vi.fn(),
  shortUpdate: vi.fn(),
  shortDelete: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: { short: { findUnique: shortFindUnique, update: shortUpdate, delete: shortDelete } } }));
vi.mock("@/app/lib/auth", () => ({ getAuthUser: vi.fn().mockResolvedValue({ id: 1, role: "UPLOADER" }) }));
vi.mock("@/lib/blob-storage", () => ({ blobStorageService: { resolveMediaUrl: (v: string | null) => v } }));
vi.mock("@/lib/job-queue", () => ({ enqueue: vi.fn().mockResolvedValue("job-1") }));
// next/server's after() only works inside a real request lifecycle (it reads
// an AsyncLocalStorage context the Next.js server sets up); calling the route
// directly like this, with no real server around it, has no such context, so
// the real after() throws "called outside a request scope". The route's own
// behavior isn't what's under test here (generateShortThumbnailNow isn't even
// mocked) — just don't run the callback, since a unit test shouldn't trigger
// a real thumbnail-generation job as a side effect anyway.
vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return { ...actual, after: vi.fn() };
});

import { getAuthUser } from "@/app/lib/auth";
import { GET, PATCH, DELETE } from "@/app/api/shorts/[id]/route";

const mockGetAuthUser = getAuthUser as any;

function req(method: string, body?: unknown) {
  return new NextRequest("https://albizmedia.com/api/shorts/1", {
    method,
    headers: body !== undefined ? { "content-type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}
function params() {
  return { params: Promise.resolve({ id: "1" }) };
}

// Regression coverage: the M-12 media-URL validation fix crashed with an
// unhandled 500 (`Cannot read properties of null (reading 'trim')`) instead
// of a clean 400 when a client sent an explicit `videoUrl: null` — caught by
// this pass's own adversarial self-review, not by the original test suite.

describe("PATCH /api/shorts/[id] — null media URL handling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAuthUser.mockResolvedValue({ id: 1, role: "UPLOADER" });
    shortFindUnique.mockResolvedValue({ id: 1, userId: 1, status: "draft" });
    shortUpdate.mockResolvedValue({ id: 1, videoUrl: "https://cdn.example.com/v.mp4", thumbnailUrl: null });
  });

  it("returns a clean 400 (not a 500) when videoUrl is explicitly null", async () => {
    const res = await PATCH(req("PATCH", { videoUrl: null }), params());
    expect(res.status).toBe(400);
  });

  it("returns a clean 400 when videoUrl is an empty string", async () => {
    const res = await PATCH(req("PATCH", { videoUrl: "" }), params());
    expect(res.status).toBe(400);
  });

  it("returns a clean 400 (not a 500) when videoUrl is an unsafe URL", async () => {
    const res = await PATCH(req("PATCH", { videoUrl: "http://169.254.169.254/" }), params());
    expect(res.status).toBe(400);
  });

  it("accepts videoUrl: null being absent entirely (field not included in the update)", async () => {
    const res = await PATCH(req("PATCH", { title: "New title" }), params());
    expect(res.status).toBe(200);
  });

  it("accepts thumbnailUrl explicitly set to null (clearing it is legitimate)", async () => {
    const res = await PATCH(req("PATCH", { thumbnailUrl: null }), params());
    expect(res.status).toBe(200);
    expect(shortUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ thumbnailUrl: null }) }));
  });

  it("accepts a valid videoUrl update", async () => {
    const res = await PATCH(req("PATCH", { videoUrl: "https://cdn.example.com/new.mp4" }), params());
    expect(res.status).toBe(200);
  });

  it("returns a clean 400 when thumbnailUrl is an unsafe URL", async () => {
    const res = await PATCH(req("PATCH", { thumbnailUrl: "http://169.254.169.254/" }), params());
    expect(res.status).toBe(400);
  });
});

// Auth/ownership/existence guards are identical across all three handlers
// (resolveShort + the role check run first in each) — exercised once per
// handler here rather than only for PATCH, since GET and DELETE had zero
// coverage at all before this.
describe("GET/PATCH/DELETE /api/shorts/[id] — authorization & lookup guards", () => {
  const handlers = [
    ["GET", GET] as const,
    ["PATCH", PATCH] as const,
    ["DELETE", DELETE] as const,
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  for (const [label, handler] of handlers) {
    describe(label, () => {
      it("401s with no authenticated user", async () => {
        mockGetAuthUser.mockResolvedValue(null);
        const res = await handler(req(label), params());
        expect(res.status).toBe(401);
      });

      it("403s for a role outside UPLOADER/ADMIN", async () => {
        mockGetAuthUser.mockResolvedValue({ id: 1, role: "NORMAL" });
        const res = await handler(req(label), params());
        expect(res.status).toBe(403);
      });

      it("404s when the short doesn't exist", async () => {
        mockGetAuthUser.mockResolvedValue({ id: 1, role: "UPLOADER" });
        shortFindUnique.mockResolvedValue(null);
        const res = await handler(req(label), params());
        expect(res.status).toBe(404);
      });

      it("403s when a non-admin doesn't own the short", async () => {
        mockGetAuthUser.mockResolvedValue({ id: 1, role: "UPLOADER" });
        shortFindUnique.mockResolvedValue({ id: 1, userId: 999, status: "draft" });
        const res = await handler(req(label), params());
        expect(res.status).toBe(403);
      });
    });
  }
});

describe("PATCH /api/shorts/[id] — editable-status guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAuthUser.mockResolvedValue({ id: 1, role: "UPLOADER" });
  });

  it("422s when a non-admin owner tries to edit a short outside draft/rejected", async () => {
    shortFindUnique.mockResolvedValue({ id: 1, userId: 1, status: "published" });
    const res = await PATCH(req("PATCH", { title: "New title" }), params());
    expect(res.status).toBe(422);
    expect(shortUpdate).not.toHaveBeenCalled();
  });

  it("lets an admin edit a short regardless of status or ownership", async () => {
    mockGetAuthUser.mockResolvedValue({ id: 1, role: "ADMIN" });
    shortFindUnique.mockResolvedValue({ id: 1, userId: 999, status: "published" });
    shortUpdate.mockResolvedValue({ id: 1, title: "New title", videoUrl: "https://cdn.example.com/v.mp4", thumbnailUrl: "https://cdn.example.com/t.jpg" });
    const res = await PATCH(req("PATCH", { title: "New title" }), params());
    expect(res.status).toBe(200);
  });
});

describe("DELETE /api/shorts/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAuthUser.mockResolvedValue({ id: 1, role: "UPLOADER" });
  });

  it("422s when a non-admin owner tries to delete a short outside draft/rejected", async () => {
    shortFindUnique.mockResolvedValue({ id: 1, userId: 1, status: "published" });
    const res = await DELETE(req("DELETE"), params());
    expect(res.status).toBe(422);
    expect(shortDelete).not.toHaveBeenCalled();
  });

  it("deletes a draft short the user owns", async () => {
    shortFindUnique.mockResolvedValue({ id: 1, userId: 1, status: "draft" });
    shortDelete.mockResolvedValue({ id: 1 });
    const res = await DELETE(req("DELETE"), params());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect(shortDelete).toHaveBeenCalledWith({ where: { id: 1 } });
  });

  it("lets an admin delete a short regardless of status or ownership", async () => {
    mockGetAuthUser.mockResolvedValue({ id: 1, role: "ADMIN" });
    shortFindUnique.mockResolvedValue({ id: 1, userId: 999, status: "published" });
    shortDelete.mockResolvedValue({ id: 1 });
    const res = await DELETE(req("DELETE"), params());
    expect(res.status).toBe(200);
  });
});
