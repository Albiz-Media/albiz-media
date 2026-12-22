import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const h = vi.hoisted(() => ({ account: {} as any, mailed: "", endAllSessions: vi.fn() }));
vi.mock("@/server/auth/sessions", () => ({ endAllSessions: h.endAllSessions }));
vi.mock("@/lib/prisma", () => {
  // Behaves like the database for these lookups, including filter objects
  const matches = (stored: any, wanted: any) =>
    typeof wanted === "object" && wanted !== null ? stored !== null : stored === wanted;
  return {
    prisma: {
      user: {
        findUnique: async () => h.account,
        findFirst: async ({ where }: any) =>
          matches(h.account.resetPasswordToken, where.resetPasswordToken) ? h.account : null,
        update: async ({ data }: any) => Object.assign(h.account, data),
      },
    },
  };
});
vi.mock("@/app/lib/auth-crypto", () => ({
  generateToken: () => "a".repeat(64),
  hashPassword: async (p: string) => `hashed:${p}`,
}));
vi.mock("@/app/lib/email", () => ({ sendEmail: vi.fn() }));
vi.mock("@/app/lib/email-templates", () => ({
  resetPasswordTemplate: ({ token }: any) => {
    h.mailed = token;
    return { subject: "s", html: "h" };
  },
}));
vi.mock("@/lib/password-breach", () => ({ validateNewPassword: async () => null }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => ({ allowed: true }) }));
vi.mock("@/lib/audit", () => ({ writeAuditLog: vi.fn(), extractIp: () => "1.1.1.1" }));
vi.mock("@/lib/extract-ip", () => ({ extractIp: () => "1.1.1.1" }));

import { POST as forgot } from "../forgot-password/route";
import { POST as reset } from "./route";

const post = (body: unknown) => new NextRequest("https://app.test/api", { method: "POST", body: JSON.stringify(body) });
const useLink = (token: unknown) => reset(post({ token, password: "new-password-value" }));

describe("password reset links", () => {
  beforeEach(async () => {
    h.endAllSessions.mockClear();
    h.account = { id: 1, name: "A", email: "a@test.dev", password: "old", resetPasswordToken: null };
    await forgot(post({ email: "a@test.dev" }));
  });

  it("stores only a hash, while the email carries the code", () => {
    expect(h.mailed).toBe("a".repeat(64));
    expect(h.account.resetPasswordToken).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(h.account.resetPasswordToken).not.toContain(h.mailed);
  });

  it("resets the password with the emailed link, once only", async () => {
    expect((await useLink(h.mailed)).status).toBe(200);
    expect(h.account.password).toBe("hashed:new-password-value");
    expect(h.endAllSessions).toHaveBeenCalledTimes(1);
    expect(h.endAllSessions).toHaveBeenCalledWith(1, "PASSWORD_RESET");
    expect((await useLink(h.mailed)).status).toBe(400);
  });

  it.each([
    ["the stored value", () => h.account.resetPasswordToken],
    ["a wrong code", () => "b".repeat(64)],
    ["a search condition", () => ({ not: null })],
  ])("refuses %s", async (_label, token) => {
    expect((await useLink(token())).status).toBe(400);
    expect(h.account.password).toBe("old");
  });

  it("still accepts a link sent before hashing", async () => {
    h.account.resetPasswordToken = "c".repeat(64);
    h.account.resetPasswordTokenExpiry = new Date(Date.now() + 60_000);
    expect((await useLink("c".repeat(64))).status).toBe(200);
  });

  it("refuses an expired link", async () => {
    h.account.resetPasswordTokenExpiry = new Date(Date.now() - 1000);
    expect((await useLink(h.mailed)).status).toBe(400);
    expect(h.account.password).toBe("old");
  });
});
