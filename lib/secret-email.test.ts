import { describe, it, expect, afterEach, vi } from "vitest";
import { sealEmailHtml, openEmailHtml } from "./secret-email";

const html = '<a href="https://example.com/verify?token=abc123">Verify</a>';
afterEach(() => vi.unstubAllEnvs());

describe("queued secret emails", () => {
  it.each(["verify-email", "reset-password", "invite", "2fa-code"])("hides and restores %s", template => {
    vi.stubEnv("NEXTAUTH_SECRET", "test-secret");
    const stored = sealEmailHtml(html, template);
    expect(stored).not.toContain("abc123");
    expect(openEmailHtml(stored)).toBe(html);
  });
  it("leaves other emails and already-queued ones as they are", () => {
    vi.stubEnv("NEXTAUTH_SECRET", "test-secret");
    expect(sealEmailHtml(html, "welcome")).toBe(html);
    expect(openEmailHtml(html)).toBe(html);
  });
  it("cannot be read with a different secret", () => {
    vi.stubEnv("NEXTAUTH_SECRET", "test-secret");
    const stored = sealEmailHtml(html, "invite");
    vi.stubEnv("NEXTAUTH_SECRET", "another");
    expect(() => openEmailHtml(stored)).toThrow();
  });
});
