import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: { user: { findUniqueOrThrow: vi.fn(async () => ({ role: "USER", sessionVersion: 4 })) } },
}));

import { createRequire } from "node:module";
import { realtimePublicUrl, realtimeTicket } from "./realtime";

// The live server's own check (a separate plain-JS process).
const { verifyRealtimeToken } = createRequire(import.meta.url)("../../realtime/verify-token.js");

const at = (host: string) => new Request(`http://${host}/api/mobile/v1/realtime/token`, { headers: { host } });
const env = { ...process.env };

beforeEach(() => {
  process.env.REALTIME_ENABLED = "true";
  process.env.SOCKET_AUTH_SECRET = "test-secret";
  process.env.REALTIME_PORT = "3031";
  delete process.env.REALTIME_PUBLIC_URL;
  vi.stubEnv("NODE_ENV", "development");
});
afterEach(() => {
  process.env = { ...env };
  vi.unstubAllEnvs();
});

describe("realtimePublicUrl", () => {
  it("uses the configured address when there is one", () => {
    process.env.REALTIME_PUBLIC_URL = "wss://albizmedia.com/ws";
    expect(realtimePublicUrl(at("api.albizmedia.com"))).toBe("wss://albizmedia.com/ws");
  });

  it("locally, follows the host the phone used, on the realtime port", () => {
    expect(realtimePublicUrl(at("my-mac.local:3030"))).toBe("ws://my-mac.local:3031");
    expect(realtimePublicUrl(at("localhost:3030"))).toBe("ws://localhost:3031");
  });

  it("never trusts the request host in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(realtimePublicUrl(at("evil.example:3030"))).toBeNull();
  });
});

describe("realtimeTicket", () => {
  it("gives a signed one-connection token for the person", async () => {
    const ticket = await realtimeTicket(31, at("localhost:3030"));
    expect(ticket).toMatchObject({ enabled: true, url: "ws://localhost:3031", expiresInSeconds: 60 });
    const body = JSON.parse(Buffer.from(ticket.token!.split(".")[1], "base64url").toString());
    expect(body).toMatchObject({ userId: 31, role: "USER", sessionVersion: 4 });
    expect(body.exp - Math.floor(Date.now() / 1000)).toBeLessThanOrEqual(60);
    expect(verifyRealtimeToken(ticket.token, "test-secret")).toMatchObject({ userId: 31 });
    expect(verifyRealtimeToken(ticket.token, "another-secret")).toBeNull();
    expect(ticket.events).toEqual(["notification:new", "notification:read", "profile:counts"]);
  });

  it("says off (no token) when live updates are switched off", async () => {
    process.env.REALTIME_ENABLED = "false";
    expect(await realtimeTicket(31, at("localhost:3030"))).toMatchObject({ enabled: false, url: null, token: null });
  });

  it("says off in production without a configured address", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(await realtimeTicket(31, at("localhost:3030"))).toMatchObject({ enabled: false, token: null });
  });
});
