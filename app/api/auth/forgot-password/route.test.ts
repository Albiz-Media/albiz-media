import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const h = vi.hoisted(() => ({ find: vi.fn(), update: vi.fn(), send: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { update: h.update } } }));
vi.mock("@/server/services/accounts", () => ({ findUserByEmail: h.find }));
vi.mock("@/app/lib/email", () => ({ sendEmail: h.send }));
vi.mock("@/app/lib/email-templates", () => ({ resetPasswordTemplate: () => ({ subject: "s", html: "h" }) }));
vi.mock("@/lib/redis", () => ({ getRedis: () => null }));

import { POST } from "./route";

const post = (body: unknown) =>
  POST(new NextRequest("https://albizmedia.com/api/auth/forgot-password", { method: "POST", body: JSON.stringify(body) }));

describe("POST /api/auth/forgot-password", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sends the link to the stored address, not to the typed text", async () => {
    h.find.mockResolvedValue({ id: 1, name: "A", email: "alex@example.com" });
    expect((await post({ email: "Alex@Example.com" })).status).toBe(200);
    expect(h.send).toHaveBeenCalledWith(expect.objectContaining({ to: "alex@example.com" }));
  });

  it("says success and sends nothing for an unknown address", async () => {
    h.find.mockResolvedValue(null);
    expect(await (await post({ email: "no@one.test" })).json()).toEqual({ success: true });
    expect(h.send).not.toHaveBeenCalled();
  });

  it("refuses an email that is not text", async () => {
    expect((await post({ email: { not: "" } })).status).toBe(400);
    expect(h.find).not.toHaveBeenCalled();
  });
});
