import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { createHash } from "crypto";

const h = vi.hoisted(() => ({
  findUnique: vi.fn(),
  findFirst: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  hashPassword: vi.fn(async () => "hashed"),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: { user: { findUnique: h.findUnique, findFirst: h.findFirst, create: h.create, update: h.update } },
}));
vi.mock("@/app/lib/auth-crypto", () => ({ hashPassword: h.hashPassword, generateToken: () => "t" }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => ({ allowed: true }) }));
vi.mock("@/lib/audit", () => ({ writeAuditLog: vi.fn(), extractIp: () => "1.1.1.1" }));
vi.mock("@/server/auth/sessions", () => ({ endAllSessions: vi.fn() }));

import { checkPassword } from "./password-policy";
import { validateNewPassword, BREACHED_PASSWORD_MESSAGE } from "./password-breach";
import { POST as resetPassword } from "@/app/api/auth/reset-password/route";

const GOOD = "correct-horse-battery";
const sha = (p: string) => createHash("sha1").update(p).digest("hex").toUpperCase();
const answer = (body: string) => vi.fn(async () => new Response(body));

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("password rule", () => {
  it("requires 8 characters and refuses common passwords", () => {
    expect(checkPassword("1234567")).toMatch(/at least 8 characters/);
    expect(checkPassword(undefined)).toMatch(/at least 8 characters/);
    expect(checkPassword("Password123")).toMatch(/too common/);
    expect(checkPassword(GOOD)).toBeNull();
  });

  it("refuses a breached password, sending only 5 hash characters", async () => {
    const fetchMock = answer(`AAAA:1\r\n${sha(GOOD).slice(5)}:12\r\n`);
    vi.stubGlobal("fetch", fetchMock);
    expect(await validateNewPassword(GOOD)).toBe(BREACHED_PASSWORD_MESSAGE);
    const url = String((fetchMock.mock.calls[0] as unknown[])[0]);
    expect(url).toBe(`https://api.pwnedpasswords.com/range/${sha(GOOD).slice(0, 5)}`);
  });

  it("accepts a password that is not listed, including padding lines", async () => {
    vi.stubGlobal("fetch", answer(`AAAA:3\r\n${sha(GOOD).slice(5)}:0\r\n`));
    expect(await validateNewPassword(GOOD)).toBeNull();
  });

  it.each([
    ["the service is unreachable", vi.fn(async () => { throw new Error("offline"); })],
    ["the service errors", vi.fn(async () => new Response("", { status: 503 }))],
  ])("accepts a good password when %s", async (_label, fetchMock) => {
    vi.stubGlobal("fetch", fetchMock);
    expect(await validateNewPassword(GOOD)).toBeNull();
  });

  it("can be switched off", async () => {
    vi.stubEnv("PASSWORD_BREACH_CHECK", "off");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await validateNewPassword(GOOD)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("reset password route", () => {
  const reset = (password: string) =>
    resetPassword(new NextRequest("https://app.test/api", { method: "POST", body: JSON.stringify({ token: "t", password }) }));

  beforeEach(() => {
    h.findFirst.mockResolvedValue({ id: 1, resetPasswordTokenExpiry: new Date(Date.now() + 60_000) });
    vi.stubGlobal("fetch", answer(""));
  });

  it("changes nothing when the password is refused", async () => {
    const res = await reset("short12");
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/at least 8/);
    expect(h.update).not.toHaveBeenCalled();
  });

  it("saves an acceptable password", async () => {
    expect((await reset(GOOD)).status).toBe(200);
    expect(h.update).toHaveBeenCalledTimes(1);
  });
});
