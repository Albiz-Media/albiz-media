import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { createHmac } from "crypto";

const sync = vi.hoisted(() => ({
  saveSocialMessage: vi.fn(),
  fetchInstagramUserProfile: vi.fn(),
  persistIncomingMedia: vi.fn(),
  fetchWhatsAppMediaUrl: vi.fn(),
  extractWhatsAppTextContent: vi.fn((m: { text?: { body?: string } }) => m.text?.body ?? ""),
  markOutboundMessagesReadByWatermark: vi.fn(),
  markMessageReadByExternalId: vi.fn(),
}));
vi.mock("@/lib/social-sync", () => sync);
vi.mock("@/lib/prisma", () => ({
  prisma: { socialConnection: { findFirst: vi.fn().mockResolvedValue({ id: 1, accessToken: "t" }) } },
}));

import { GET, POST } from "./route";

const dm = { entry: [{ id: "p", messaging: [{ sender: { id: "s" }, recipient: { id: "p" }, message: { mid: "m1", text: "hi ✓" } }] }] };
const payloads: Record<string, unknown> = {
  whatsapp: { entry: [{ changes: [{ field: "messages", value: { messages: [{ id: "w1", from: "1555", text: { body: "hi" } }] } }] }] },
  instagram: dm,
  facebook: dm,
  messenger: dm,
  twitter: { direct_message_events: [{ type: "message_create", id: "x1", message_create: { sender_id: "s", message_data: { text: "hi" } } }] },
};

const ctx = (platform: string) => ({ params: Promise.resolve({ platform }) });

function post(platform: string, secret?: string) {
  const body = JSON.stringify(payloads[platform] ?? {});
  const headers: Record<string, string> = {};
  if (secret) {
    const twitter = platform === "twitter";
    headers[twitter ? "x-twitter-webhooks-signature" : "x-hub-signature-256"] =
      "sha256=" + createHmac("sha256", secret).update(body).digest(twitter ? "base64" : "hex");
  }
  return POST(
    new NextRequest(`https://app.test/api/social/webhook/${platform}`, { method: "POST", body, headers }),
    ctx(platform),
  );
}

describe("social webhook verification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("META_APP_SECRET", "meta-secret");
    vi.stubEnv("INSTAGRAM_APP_SECRET", "ig-secret");
    vi.stubEnv("TWITTER_CLIENT_SECRET", "x-secret");
    vi.stubEnv("META_WEBHOOK_VERIFY_TOKEN", "my-token");
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ["whatsapp", "meta-secret"],
    ["instagram", "ig-secret"],
    ["instagram", "meta-secret"],
    ["facebook", "meta-secret"],
    ["messenger", "meta-secret"],
    ["twitter", "x-secret"],
  ])("saves a genuine %s message signed with %s", async (platform, secret) => {
    const res = await post(platform, secret);
    expect(res.status).toBe(200);
    expect(sync.saveSocialMessage).toHaveBeenCalledTimes(1);
  });

  it.each(["whatsapp", "instagram", "facebook", "messenger", "twitter"])(
    "refuses unsigned and wrongly signed %s messages",
    async platform => {
      expect((await post(platform)).status).toBe(401);
      expect((await post(platform, "wrong-secret")).status).toBe(401);
      expect(sync.saveSocialMessage).not.toHaveBeenCalled();
    },
  );

  it("refuses everything when the secret is not set", async () => {
    vi.stubEnv("META_APP_SECRET", "");
    expect((await post("facebook", "meta-secret")).status).toBe(401);
    expect(sync.saveSocialMessage).not.toHaveBeenCalled();
  });

  it("still acknowledges platforms that have no handler", async () => {
    expect((await post("linkedin")).status).toBe(200);
  });

  const verify = (token: string) =>
    GET(
      new NextRequest(`https://app.test/api/social/webhook/facebook?hub.mode=subscribe&hub.challenge=42&hub.verify_token=${token}`),
      ctx("facebook"),
    );

  it("answers Meta's registration check only with the configured token", async () => {
    const ok = await verify("my-token");
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("42");
    expect((await verify("albiz_webhook_verify")).status).toBe(403);
    vi.stubEnv("META_WEBHOOK_VERIFY_TOKEN", "");
    expect((await verify("")).status).toBe(403);
  });
});
