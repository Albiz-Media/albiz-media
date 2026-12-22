import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const h = vi.hoisted(() => ({ getAuthUser: vi.fn(), findMany: vi.fn() }));
vi.mock("@/app/lib/auth", () => ({ getAuthUser: h.getAuthUser }));
vi.mock("@/lib/redis", () => ({ getRedis: () => null }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findMany: h.findMany } } }));
vi.mock("@/lib/blob-storage", () => ({ blobStorageService: { resolveMediaUrl: (v: string) => v } }));

import { guardSignedIn, guardPublic } from "./api-guard";

const request = (ip?: string) =>
  new NextRequest("https://app.test/api/x", { headers: ip ? { "x-forwarded-for": ip } : {} });

describe("API guard", () => {
  beforeEach(() => vi.clearAllMocks());

  it("refuses visitors with 401 and the wrong role with 403", async () => {
    h.getAuthUser.mockResolvedValue(null);
    expect((await guardSignedIn(request(), "a", 5))?.status).toBe(401);
    h.getAuthUser.mockResolvedValue({ id: 1, role: "USER" });
    expect((await guardSignedIn(request(), "a", 5, "ADMIN"))?.status).toBe(403);
    h.getAuthUser.mockResolvedValue({ id: 2, role: "ADMIN" });
    expect(await guardSignedIn(request(), "a", 5, "ADMIN")).toBeNull();
  });

  it("limits each user separately and says when to retry", async () => {
    h.getAuthUser.mockResolvedValue({ id: 10 });
    for (let i = 0; i < 3; i++) expect(await guardSignedIn(request(), "b", 3)).toBeNull();
    const refused = await guardSignedIn(request(), "b", 3);
    expect(refused?.status).toBe(429);
    expect(Number(refused?.headers.get("Retry-After"))).toBeGreaterThan(0);
    h.getAuthUser.mockResolvedValue({ id: 11 });
    expect(await guardSignedIn(request(), "b", 3)).toBeNull();
  });

  it("limits visitors per address, and not at all when the address is unknown", async () => {
    expect(await guardPublic(request("1.1.1.1"), "c", 1)).toBeNull();
    expect((await guardPublic(request("1.1.1.1"), "c", 1))?.status).toBe(429);
    expect(await guardPublic(request("2.2.2.2"), "c", 1)).toBeNull();
    for (let i = 0; i < 3; i++) expect(await guardPublic(request(), "c", 1)).toBeNull();
  });
});
