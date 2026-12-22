import { describe, expect, it } from "vitest";
import { explainPushClientError } from "@/app/lib/push/classify-client-error";

describe("explainPushClientError", () => {
  it("names the Brave setting for a push service error", () => {
    expect(explainPushClientError(new Error("Registration failed - push service error"))).toMatch(/Use Google services for push messaging/);
  });

  it("explains blocked notifications", () => {
    expect(explainPushClientError({ code: "messaging/permission-blocked", message: "x" })).toMatch(/blocked/);
    expect(explainPushClientError(new DOMException("denied", "NotAllowedError"))).toMatch(/blocked/);
  });

  it("points at mixed-up Firebase values when Firebase refuses the subscription", () => {
    expect(explainPushClientError({ code: "messaging/token-subscribe-failed", message: "x" })).toMatch(/different Firebase projects/);
  });

  it("explains an unreachable network", () => {
    expect(explainPushClientError(new TypeError("Failed to fetch"))).toMatch(/network/);
  });

  it("falls back to the original message", () => {
    expect(explainPushClientError(new Error("something odd"))).toBe("something odd");
    expect(explainPushClientError("plain text")).toBe("plain text");
  });
});
