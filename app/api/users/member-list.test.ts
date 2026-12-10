import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { getAuthUser, userFindMany, notificationFindMany, postFindMany, queryRaw } = vi.hoisted(() => ({
  getAuthUser: vi.fn(),
  userFindMany: vi.fn(),
  notificationFindMany: vi.fn(),
  postFindMany: vi.fn(),
  queryRaw: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findMany: userFindMany },
    notification: { findMany: notificationFindMany },
    post: { findMany: postFindMany },
    $queryRaw: queryRaw,
  },
}));
vi.mock("@/app/lib/auth", () => ({ getAuthUser, unauthorized: vi.fn() }));
vi.mock("@/lib/blob-storage", () => ({ blobStorageService: { resolveMediaUrl: (v: string | null) => v || null } }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ allowed: true, resetAt: Date.now() })) }));
vi.mock("@/lib/realtime-publish", () => ({ publishToUser: vi.fn() }));
vi.mock("@/lib/circle-email-service", () => ({ sendNewPostEmail: vi.fn() }));
vi.mock("@/lib/editor-workflow", () => ({ transitionPostState: vi.fn() }));
vi.mock("@/lib/editor-assignment", () => ({ autoAssignEditor: vi.fn() }));

import { GET as listUsers } from "./route";
import { GET as listNotifications } from "../notifications/route";
import { GET as listPosts } from "../posts/route";

const request = (path: string) => new NextRequest(`http://localhost${path}`);
const SENSITIVE = ["password", "email"];

beforeEach(() => {
  vi.clearAllMocks();
  getAuthUser.mockResolvedValue({ id: 1, role: "NORMAL" });
  userFindMany.mockResolvedValue([{ id: 2, name: "Sam", handle: "sam", avatar: "a.png", role: "CIRCLE" }]);
});

describe("member list", () => {
  it("is refused to ordinary users and visitors", async () => {
    expect((await listUsers(request("/api/users"))).status).toBe(403);
    getAuthUser.mockResolvedValue(null);
    expect((await listUsers(request("/api/users"))).status).toBe(401);
    expect(userFindMany).not.toHaveBeenCalled();
  });

  it("is still available to admins", async () => {
    getAuthUser.mockResolvedValue({ id: 1, role: "ADMIN" });
    expect((await listUsers(request("/api/users"))).status).toBe(200);
  });
});

describe("details sent with the item instead", () => {
  it("attaches only the senders of the notifications", async () => {
    notificationFindMany.mockResolvedValue([
      { id: 9, type: "FOLLOW", userId: 2 },
      { id: 8, type: "CIRCLE_WELCOME", userId: 77 },
    ]);
    const body = await (await listNotifications(request("/api/notifications"))).json();
    expect(body[0].user).toMatchObject({ id: 2, name: "Sam", role: "CIRCLE" });
    expect(body[1].user).toBeNull();
    const query = userFindMany.mock.calls[0][0];
    expect(query.where).toEqual({ id: { in: [2, 77] } });
    for (const field of SENSITIVE) expect(query.select).not.toHaveProperty(field);
  });

  it("attaches the author to posts requested by id", async () => {
    queryRaw.mockResolvedValue([{ id: 5 }]);
    postFindMany.mockResolvedValue([{ id: 5, userId: 2, type: "POST" }]);
    const body = await (await listPosts(request("/api/posts?ids=5"))).json();
    expect(body[0].user).toMatchObject({ id: 2, name: "Sam" });
    for (const field of SENSITIVE) expect(userFindMany.mock.calls[0][0].select).not.toHaveProperty(field);
  });
});
