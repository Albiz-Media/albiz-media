import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { queryRawMock, executeRawMock, postFindManyMock, postDeleteMock, postFindUniqueMock, postUpdateMock, getAuthUserMock, rateLimitMock, transitionPostStateMock } = vi.hoisted(() => ({
  queryRawMock: vi.fn(),
  executeRawMock: vi.fn(),
  postFindManyMock: vi.fn(),
  postDeleteMock: vi.fn(),
  postFindUniqueMock: vi.fn(),
  postUpdateMock: vi.fn(),
  getAuthUserMock: vi.fn(),
  rateLimitMock: vi.fn(),
  transitionPostStateMock: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $queryRaw: queryRawMock,
    $executeRaw: executeRawMock,
    post: { create: vi.fn(), findMany: postFindManyMock, delete: postDeleteMock, findUnique: postFindUniqueMock, update: postUpdateMock },
    user: { findUnique: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]) },
    editorSectionAssignment: { findUnique: vi.fn().mockResolvedValue(null) },
  },
}));
vi.mock("@/app/lib/auth", () => ({ getAuthUser: getAuthUserMock, unauthorized: () => Response.json({ error: "Unauthorized" }, { status: 401 }) }));
vi.mock("@/server/admin-auth/session", async () => (await import("@/server/admin-auth/test-support")).fakeAdminSession(() => getAuthUserMock()));
vi.mock("@/lib/blob-storage", () => ({ blobStorageService: { resolveMediaUrl: (v: string | null) => v } }));
vi.mock("@/lib/circle-email-service", () => ({ sendNewPostEmail: vi.fn() }));
vi.mock("@/lib/editor-workflow", () => ({ transitionPostState: transitionPostStateMock }));
vi.mock("@/lib/editor-assignment", () => ({ autoAssignEditor: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: rateLimitMock }));
vi.mock("@/lib/html-sanitize", () => ({ sanitizeHtml: (s: string) => s, sanitizeArticleHtml: (s: string) => s }));
vi.mock("@/lib/realtime-publish", () => ({ publishToUser: vi.fn(), publishToUsers: vi.fn() }));

import * as adminNews from "@/app/api/admin/news/route";
import * as website from "@/app/api/posts/route";

const req = (path: string, method: string, body?: unknown) =>
  new NextRequest(`https://example.test${path}`, {
    method,
    ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  });

const ADMIN = { id: 1, role: "ADMIN", canPost: true, name: "Admin" };
const AUTHOR = { id: 5, role: "AUTHOR", canPost: true, name: "Author" };

beforeEach(() => {
  vi.clearAllMocks();
  rateLimitMock.mockResolvedValue({ allowed: true });
  queryRawMock.mockResolvedValue([]);
  executeRawMock.mockResolvedValue(1);
  postFindManyMock.mockResolvedValue([]);
  postFindUniqueMock.mockResolvedValue({ status: "draft", userId: 99, assignedEditorId: null, sectionId: null, type: "ARTICLE" });
  postUpdateMock.mockResolvedValue({});
  transitionPostStateMock.mockResolvedValue(undefined);
});

describe("/api/admin/news: the admin door", () => {
  it("refuses signed-out callers and every non-admin role on every method", async () => {
    const calls: [string, () => Promise<Response>][] = [
      ["GET", () => adminNews.GET(req("/api/admin/news?status=all", "GET"))],
      ["POST", () => adminNews.POST(req("/api/admin/news", "POST", { type: "article", title: "x" }))],
      ["PUT", () => adminNews.PUT(req("/api/admin/news", "PUT", { postId: 1, title: "x" }))],
      ["DELETE", () => adminNews.DELETE(req("/api/admin/news", "DELETE", { postId: 1 }))],
    ];
    for (const [name, call] of calls) {
      getAuthUserMock.mockResolvedValue(null);
      expect((await call()).status, `${name} signed out`).toBe(401);
      for (const role of ["NORMAL", "CIRCLE", "AUTHOR", "EDITOR", "UPLOADER"]) {
        getAuthUserMock.mockResolvedValue({ id: 7, role, canPost: true, name: "x" });
        expect((await call()).status, `${name} as ${role}`).toBe(401);
      }
    }
    expect(postFindManyMock).not.toHaveBeenCalled();
    expect(postDeleteMock).not.toHaveBeenCalled();
    expect(postUpdateMock).not.toHaveBeenCalled();
  });

  it("lets an ADMIN list every post in every status", async () => {
    getAuthUserMock.mockResolvedValue(ADMIN);
    const res = await adminNews.GET(req("/api/admin/news?status=all", "GET"));
    expect(res.status).toBe(200);
    expect(postFindManyMock).toHaveBeenCalled();
  });

  it("lets an ADMIN list one author's posts in every status", async () => {
    getAuthUserMock.mockResolvedValue(ADMIN);
    queryRawMock.mockResolvedValue([{ id: 3 }]);
    const res = await adminNews.GET(req("/api/admin/news?userId=42&status=all", "GET"));
    expect(res.status).toBe(200);
    expect(postFindManyMock).toHaveBeenCalled();
  });

  it("lets an ADMIN edit another person's post, including one in review", async () => {
    getAuthUserMock.mockResolvedValue(ADMIN);
    postFindUniqueMock.mockResolvedValue({ status: "under_review", userId: 99, assignedEditorId: null, sectionId: null, type: "ARTICLE" });
    const res = await adminNews.PUT(req("/api/admin/news", "PUT", { postId: 10, title: "Fixed headline" }));
    expect(res.status).toBe(200);
    expect(postUpdateMock).toHaveBeenCalled();
  });

  it("lets an ADMIN delete another person's post, including one in review", async () => {
    getAuthUserMock.mockResolvedValue(ADMIN);
    postFindUniqueMock.mockResolvedValue({ status: "submitted", userId: 99 });
    const res = await adminNews.DELETE(req("/api/admin/news", "DELETE", { postId: 10 }));
    expect(res.status).toBe(200);
    expect(postDeleteMock).toHaveBeenCalledWith({ where: { id: 10 } });
  });
});

describe("/api/posts: the website door never carries admin powers", () => {
  it("an ADMIN website session cannot list every post, or another user's posts in every status", async () => {
    getAuthUserMock.mockResolvedValue(ADMIN);
    expect((await website.GET(req("/api/posts?status=all", "GET"))).status).toBe(401);
    expect((await website.GET(req("/api/posts?userId=42&status=all", "GET"))).status).toBe(401);
    expect((await website.GET(req("/api/posts?userId=42&status=drafts", "GET"))).status).toBe(401);
    expect(postFindManyMock).not.toHaveBeenCalled();
  });

  it("an ADMIN website session can still list its own posts in every status", async () => {
    getAuthUserMock.mockResolvedValue(ADMIN);
    queryRawMock.mockResolvedValue([{ id: 3 }]);
    expect((await website.GET(req("/api/posts?userId=1&status=all", "GET"))).status).toBe(200);
  });

  it("an ADMIN website session cannot edit or delete someone else's post", async () => {
    getAuthUserMock.mockResolvedValue(ADMIN);
    expect((await website.PUT(req("/api/posts", "PUT", { postId: 10, title: "x" }))).status).toBe(403);
    expect((await website.DELETE(req("/api/posts", "DELETE", { postId: 10 }))).status).toBe(403);
    expect(postUpdateMock).not.toHaveBeenCalled();
    expect(postDeleteMock).not.toHaveBeenCalled();
  });

  it("an ADMIN website session gets no bypass of the review lock on its own post", async () => {
    getAuthUserMock.mockResolvedValue(ADMIN);
    postFindUniqueMock.mockResolvedValue({ status: "submitted", userId: 1, assignedEditorId: null, sectionId: null, type: "ARTICLE" });
    expect((await website.PUT(req("/api/posts", "PUT", { postId: 10, title: "x" }))).status).toBe(400);
    expect((await website.DELETE(req("/api/posts", "DELETE", { postId: 10 }))).status).toBe(400);
  });

  it("owners keep everything they had: edit and delete their own post", async () => {
    getAuthUserMock.mockResolvedValue(AUTHOR);
    postFindUniqueMock.mockResolvedValue({ status: "draft", userId: 5, assignedEditorId: null, sectionId: null, type: "ARTICLE" });
    expect((await website.PUT(req("/api/posts", "PUT", { postId: 10, title: "mine" }))).status).toBe(200);
    expect((await website.DELETE(req("/api/posts", "DELETE", { postId: 10 }))).status).toBe(200);
  });

  it("another author still cannot touch it", async () => {
    getAuthUserMock.mockResolvedValue(AUTHOR);
    expect((await website.PUT(req("/api/posts", "PUT", { postId: 10, title: "x" }))).status).toBe(403);
    expect((await website.DELETE(req("/api/posts", "DELETE", { postId: 10 }))).status).toBe(403);
  });
});
