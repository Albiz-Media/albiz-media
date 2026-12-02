import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { getMailConfig, resetMailConfig } from "@/lib/mail/config";

const SMTP_KEYS = Object.keys(process.env).filter(key => key.startsWith("SMTP_"));
const saved: Record<string, string | undefined> = {};
for (const key of SMTP_KEYS) saved[key] = process.env[key];

function clearSmtpEnv() {
  for (const key of Object.keys(process.env)) {
    if (key.startsWith("SMTP_")) delete process.env[key];
  }
}

function baseEnv() {
  process.env.SMTP_HOST = "smtp.niamail.in";
  process.env.SMTP_PORT = "587";
  process.env.SMTP_SECURE = "false";
  process.env.SMTP_USER = "smtp_app_test";
  process.env.SMTP_PASS = "secret";
  process.env.SMTP_FROM = "no-reply@albizmedia.com";
  process.env.SMTP_FROM_NAME = "Albiz Media";
}

describe("mail config", () => {
  beforeEach(() => {
    clearSmtpEnv();
    resetMailConfig();
    baseEnv();
  });

  afterEach(() => {
    clearSmtpEnv();
    for (const [key, value] of Object.entries(saved)) {
      if (value !== undefined) process.env[key] = value;
    }
    resetMailConfig();
  });

  it("parses the provider settings", () => {
    process.env.SMTP_REQUIRE_TLS = "true";
    const cfg = getMailConfig();
    expect(cfg.host).toBe("smtp.niamail.in");
    expect(cfg.port).toBe(587);
    expect(cfg.secure).toBe(false);
    expect(cfg.requireTLS).toBe(true);
    expect(cfg.auth).toEqual({ user: "smtp_app_test", pass: "secret" });
  });

  it("reports every missing key in one error rather than one per attempt", () => {
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_FROM;
    resetMailConfig();

    try {
      getMailConfig();
      throw new Error("expected getMailConfig to throw");
    } catch (error) {
      const message = (error as Error).message;
      expect(message).toContain("SMTP_HOST is not set");
      expect(message).toContain("SMTP_USER is not set");
      expect(message).toContain("SMTP_FROM is not set");
    }
  });

  it("rejects a From address the provider will not accept", () => {
    process.env.SMTP_FROM_BRAND = "marketing@albizmedia.com";
    process.env.SMTP_ALLOWED_SENDERS = "hello@albizmedia.com,no-reply@albizmedia.com";
    resetMailConfig();

    expect(() => getMailConfig()).toThrow(/not in SMTP_ALLOWED_SENDERS/);
  });

  it("accepts senders that are on the allowed list", () => {
    process.env.SMTP_FROM_BRAND = "hello@albizmedia.com";
    process.env.SMTP_FROM_SUPPORT = "support@albizmedia.com";
    process.env.SMTP_ALLOWED_SENDERS =
      "hello@albizmedia.com,no-reply@albizmedia.com,support@albizmedia.com";
    resetMailConfig();

    const cfg = getMailConfig();
    expect(cfg.senders.brand.email).toBe("hello@albizmedia.com");
    expect(cfg.senders.support.email).toBe("support@albizmedia.com");
    expect(cfg.senders.system.email).toBe("no-reply@albizmedia.com");
  });

  it("skips the allowed-sender check when the list is empty", () => {
    process.env.SMTP_FROM_BRAND = "anything@elsewhere.test";
    resetMailConfig();
    expect(getMailConfig().senders.brand.email).toBe("anything@elsewhere.test");
  });

  it("falls back to SMTP_FROM for every role, matching pre-migration behaviour", () => {
    const cfg = getMailConfig();
    expect(cfg.senders.system.email).toBe("no-reply@albizmedia.com");
    expect(cfg.senders.brand.email).toBe("no-reply@albizmedia.com");
    expect(cfg.senders.support.email).toBe("no-reply@albizmedia.com");
    expect(cfg.senders.support.name).toBe("Albiz Media");
  });

  it("defaults `secure` from the port when SMTP_SECURE is unset", () => {
    delete process.env.SMTP_SECURE;
    process.env.SMTP_PORT = "465";
    resetMailConfig();
    expect(getMailConfig().secure).toBe(true);

    delete process.env.SMTP_SECURE;
    process.env.SMTP_PORT = "587";
    resetMailConfig();
    expect(getMailConfig().secure).toBe(false);
  });

  it("keeps the pre-migration defaults when neither port nor TLS mode is set", () => {
    delete process.env.SMTP_PORT;
    delete process.env.SMTP_SECURE;
    resetMailConfig();
    const cfg = getMailConfig();
    expect(cfg.port).toBe(465);
    expect(cfg.secure).toBe(true);
  });

  it("leaves requireTLS and pooling off unless asked, so existing relays keep working", () => {
    const cfg = getMailConfig();
    expect(cfg.requireTLS).toBe(false);
    expect(cfg.pool).toBe(false);
  });

  it("accepts the provider's own NIA_MAIL_PASSWORD naming as a fallback", () => {
    delete process.env.SMTP_PASS;
    process.env.NIA_MAIL_PASSWORD = "from-provider-docs";
    resetMailConfig();
    try {
      expect(getMailConfig().auth.pass).toBe("from-provider-docs");
    } finally {
      delete process.env.NIA_MAIL_PASSWORD;
    }
  });

  it("rejects an unusable port", () => {
    process.env.SMTP_PORT = "not-a-port";
    resetMailConfig();
    expect(() => getMailConfig()).toThrow(/SMTP_PORT must be a port number/);
  });

  it("falls back from unsubscribe mailto to reply-to, then to unsubscribe@domain", () => {
    process.env.SMTP_REPLY_TO = "support@albizmedia.com";
    resetMailConfig();
    expect(getMailConfig().unsubscribeMailto).toBe("support@albizmedia.com");

    process.env.SMTP_UNSUBSCRIBE_MAILTO = "lists@albizmedia.com";
    resetMailConfig();
    expect(getMailConfig().unsubscribeMailto).toBe("lists@albizmedia.com");

    delete process.env.SMTP_REPLY_TO;
    delete process.env.SMTP_UNSUBSCRIBE_MAILTO;
    resetMailConfig();
    expect(getMailConfig().unsubscribeMailto).toBe("unsubscribe@albizmedia.com");
  });
});
