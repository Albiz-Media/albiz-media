import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { getAuthUserMock, requestFindMany, requestCount, requestFindUnique, rateLimitMock, sectionFindMany } = vi.hoisted(() => ({
  getAuthUserMock: vi.fn(),
  requestFindMany: vi.fn(),
  requestCount: vi.fn(),
  requestFindUnique: vi.fn(),
  rateLimitMock: vi.fn(),
  sectionFindMany: vi.fn(),
}));

vi.mock("@/app/lib/auth", () => ({ getAuthUser: getAuthUserMock, unauthorized: () => Response.json({ error: "Unauthorized" }, { status: 401 }) }));
vi.mock("@/server/admin-auth/session", async () => (await import("@/server/admin-auth/test-support")).fakeAdminSession(() => getAuthUserMock()));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    circleUpgradeRequest: { findMany: requestFindMany, count: requestCount, findUnique: requestFindUnique },
    articleSection: { findMany: sectionFindMany },
  },
}));
vi.mock("@/lib/blob-storage", () => ({ blobStorageService: { resolveMediaUrl: (v: string | null) => v } }));
vi.mock("@/lib/circle-email-service", () => ({ sendCircleUpgradeApprovedEmail: vi.fn(), sendCircleUpgradeRejectedEmail: vi.fn(), sendCircleUpgradeRequestEmail: vi.fn() }));
vi.mock("@/lib/activity-logger", () => ({ logActivity: vi.fn() }));
vi.mock("@/lib/audit", () => ({ writeAuditLog: vi.fn(), extractIp: () => "1.1.1.1" }));
vi.mock("@/lib/admin-notifier", () => ({ notifyAdmin: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: rateLimitMock }));

import { GET as circleList } from "@/app/api/admin/circle-upgrades/route";
import { POST as circleApprove } from "@/app/api/admin/circle-upgrades/[id]/approve/route";
import { POST as circleReject } from "@/app/api/admin/circle-upgrades/[id]/reject/route";
import { GET as sectionsWebsite } from "@/app/api/sections/route";
import { GET as sectionsAdmin } from "@/app/api/admin/sections/route";

const req = (path: string, method = "GET") => new NextRequest(`https://example.test${path}`, { method });
const ctx = { params: Promise.resolve({ id: "12" }) };
const ROLES = ["NORMAL", "CIRCLE", "AUTHOR", "EDITOR", "UPLOADER"];

beforeEach(() => {
  vi.clearAllMocks();
  rateLimitMock.mockResolvedValue({ allowed: true, resetAt: Date.now() });
  requestFindMany.mockResolvedValue([]);
  requestCount.mockResolvedValue(0);
  requestFindUnique.mockResolvedValue(null);
  sectionFindMany.mockResolvedValue([{ id: 1, name: "News" }]);
});

describe("/api/admin/circle-upgrades (moved from /api/circle-upgrade)", () => {
  it("list: 401 signed out and for every other role (only an admin has an admin session), 200 for an ADMIN", async () => {
    getAuthUserMock.mockResolvedValue(null);
    expect((await circleList(req("/api/admin/circle-upgrades"))).status).toBe(401);
    for (const role of ROLES) {
      getAuthUserMock.mockResolvedValue({ id: 3, role });
      expect((await circleList(req("/api/admin/circle-upgrades"))).status, role).toBe(401);
    }
    expect(requestFindMany).not.toHaveBeenCalled();
    getAuthUserMock.mockResolvedValue({ id: 1, role: "ADMIN" });
    const res = await circleList(req("/api/admin/circle-upgrades?status=pending&limit=5"));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ success: true, data: [], pagination: { page: 1, limit: 5, total: 0 } });
    expect(requestFindMany).toHaveBeenCalledWith(expect.objectContaining({ where: { status: "PENDING" }, take: 5 }));
  });

  it("approve and reject: 401 signed out and for every other role (only an admin has an admin session), ADMIN reaches the request lookup", async () => {
    for (const [name, handler] of [["approve", circleApprove], ["reject", circleReject]] as const) {
      getAuthUserMock.mockResolvedValue(null);
      expect((await handler(req(`/api/admin/circle-upgrades/12/${name}`, "POST"), ctx)).status, `${name} signed out`).toBe(401);
      for (const role of ROLES) {
        getAuthUserMock.mockResolvedValue({ id: 3, role });
        expect((await handler(req(`/api/admin/circle-upgrades/12/${name}`, "POST"), ctx)).status, `${name} ${role}`).toBe(401);
      }
      expect(requestFindUnique).not.toHaveBeenCalled();
      getAuthUserMock.mockResolvedValue({ id: 1, role: "ADMIN" });
      const res = await handler(req(`/api/admin/circle-upgrades/12/${name}`, "POST"), ctx);
      expect(res.status, `${name} admin, unknown request`).toBe(404);
      expect(requestFindUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 12 } }));
      requestFindUnique.mockClear();
    }
  });
});

describe("/api/admin/analytics/visitors (moved from /api/analytics/visitors)", () => {
  it("is admin-only", async () => {
    const { GET } = await import("@/app/api/admin/analytics/visitors/route");
    getAuthUserMock.mockResolvedValue(null);
    expect((await GET(req("/api/admin/analytics/visitors"))).status).toBe(401);
    getAuthUserMock.mockResolvedValue({ id: 3, role: "AUTHOR" });
    expect((await GET(req("/api/admin/analytics/visitors"))).status).toBe(401);
  });

  it("keeps its 60-calls-a-minute cap per admin", async () => {
    const { GET } = await import("@/app/api/admin/analytics/visitors/route");
    getAuthUserMock.mockResolvedValue({ id: 1, role: "ADMIN" });
    rateLimitMock.mockResolvedValue({ allowed: false, resetAt: Date.now() + 30_000 });
    const res = await GET(req("/api/admin/analytics/visitors"));
    expect(res.status).toBe(429);
    expect(rateLimitMock).toHaveBeenCalledWith("visitor-stats:user:1", 60, 60_000);
  });
});

describe("sections: website list and admin list", () => {
  it("the website list serves ADMIN, AUTHOR, EDITOR and CIRCLE, and refuses the rest", async () => {
    getAuthUserMock.mockResolvedValue(null);
    expect((await sectionsWebsite(req("/api/sections"))).status).toBe(401);
    for (const role of ["NORMAL", "UPLOADER"]) {
      getAuthUserMock.mockResolvedValue({ id: 3, role });
      expect((await sectionsWebsite(req("/api/sections"))).status, role).toBe(403);
    }
    for (const role of ["ADMIN", "AUTHOR", "EDITOR", "CIRCLE"]) {
      getAuthUserMock.mockResolvedValue({ id: 3, role });
      const res = await sectionsWebsite(req("/api/sections"));
      expect(res.status, role).toBe(200);
      expect(await res.json()).toEqual({ sections: [{ id: 1, name: "News" }] });
    }
  });

  it("the admin list is now ADMIN only", async () => {
    getAuthUserMock.mockResolvedValue(null);
    expect((await sectionsAdmin(req("/api/admin/sections"))).status).toBe(401);
    for (const role of ["NORMAL", "CIRCLE", "AUTHOR", "EDITOR", "UPLOADER"]) {
      getAuthUserMock.mockResolvedValue({ id: 3, role });
      expect((await sectionsAdmin(req("/api/admin/sections"))).status, role).toBe(401);
    }
    getAuthUserMock.mockResolvedValue({ id: 1, role: "ADMIN" });
    expect((await sectionsAdmin(req("/api/admin/sections"))).status).toBe(200);
  });
});
