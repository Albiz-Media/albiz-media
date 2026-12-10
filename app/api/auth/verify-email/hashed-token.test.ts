import { describe, it, expect, vi, beforeEach } from "vitest";
import { hashResetToken } from "@/lib/reset-token";

const stored = { value: "" };
const user = { id: 1, name: "A", email: "a@example.com", emailVerified: null, verificationTokenExpiry: new Date(Date.now() + 60_000) };

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findFirst: vi.fn(async ({ where }) => (where.verificationToken.in.includes(stored.value) ? user : null)),
      update: vi.fn(async () => user),
    },
  },
}));
vi.mock("@/app/lib/email", () => ({ sendEmail: vi.fn(async () => {}) }));
vi.mock("@/app/lib/auth-crypto", () => ({ createAutoLoginToken: () => "auto" }));

import { GET } from "./route";
const click = (token: string) => GET(new Request(`http://x/api/auth/verify-email?token=${encodeURIComponent(token)}`));

describe("email verification codes", () => {
  beforeEach(() => { stored.value = hashResetToken("raw-code"); });

  it("accepts the emailed code against the stored fingerprint", async () => {
    expect((await click("raw-code")).status).toBe(200);
  });
  it("refuses the stored fingerprint itself", async () => {
    expect((await click(stored.value)).status).toBe(400);
  });
  it("still accepts a link sent before this change", async () => {
    stored.value = "older-readable-code";
    expect((await click("older-readable-code")).status).toBe(200);
  });
  it("refuses a wrong code", async () => {
    expect((await click("wrong")).status).toBe(400);
  });
});
