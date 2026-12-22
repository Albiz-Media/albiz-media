import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const h = vi.hoisted(() => ({ update: vi.fn(), clearCodes: vi.fn(), user: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: { user: { findUnique: async () => ({ password: "right" }), update: h.update } },
}));
vi.mock("@/app/lib/auth", () => ({
  getAuthUser: h.user,
  unauthorized: () => Response.json({ error: "Unauthorized" }, { status: 401 }),
}));
vi.mock("@/app/lib/auth-crypto", () => ({ comparePassword: async (a: string, b: string) => a === b }));
vi.mock("@/server/auth/codes", () => ({ clearCodes: h.clearCodes }));
vi.mock("@/lib/redis", () => ({ getRedis: () => null }));

import { POST } from "./route";

let userId = 100;
const post = (body?: unknown) =>
  POST(new NextRequest("https://albizmedia.com/api/auth/2fa/disable", {
    method: "POST",
    body: body === undefined ? undefined : JSON.stringify(body),
  }));

describe("POST /api/auth/2fa/disable", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    userId += 1; // a fresh rate limit per test
    h.user.mockResolvedValue({ id: userId });
  });

  it.each([
    ["no body", undefined, 400],
    ["no password", {}, 400],
    ["a password that is not text", { password: { a: 1 } }, 400],
    ["a wrong password", { password: "nope" }, 401],
  ])("stays on with %s", async (_label, body, status) => {
    expect((await post(body)).status).toBe(status);
    expect(h.update).not.toHaveBeenCalled();
  });

  it("switches off with the right password and drops live codes", async () => {
    expect((await post({ password: "right" })).status).toBe(200);
    expect(h.update).toHaveBeenCalledWith(expect.objectContaining({ data: { twoFactorEnabled: false } }));
    expect(h.clearCodes).toHaveBeenCalledWith(userId);
  });

  it("limits password guesses", async () => {
    for (let i = 0; i < 5; i++) await post({ password: "nope" });
    expect((await post({ password: "right" })).status).toBe(429);
  });
});
