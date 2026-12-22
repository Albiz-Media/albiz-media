import { describe, expect, it } from "vitest";
import { b64urlToBytes, isStaleSubscriptionError, subscriptionMatchesVapid } from "./vapid";

const KEY = "BJKuuMIU3G3T4YcdAfsMD-BlkhYBJmO_vmHvTgfXl0JKiAnzGBEbG9kPxJVLclFXw9VahLRtnlu3UqBnheMpDaA";
const OTHER = KEY.slice(0, -3) + "AAA"; // same length, different bytes
const subscriptionWith = (key: string | null) =>
  ({ options: { applicationServerKey: key ? b64urlToBytes(key).buffer : null } }) as unknown as PushSubscription;

describe("web push key handling", () => {
  it("decodes the key a browser stores", () => {
    expect(b64urlToBytes(KEY)).toHaveLength(65); // an uncompressed P-256 point
  });
  it("keeps a subscription made with the same key", () => {
    expect(subscriptionMatchesVapid(subscriptionWith(KEY), KEY)).toBe(true);
  });
  it("flags a subscription made with another key", () => {
    expect(subscriptionMatchesVapid(subscriptionWith(OTHER), KEY)).toBe(false);
  });
  it("cannot prove a mismatch when the browser hides the key", () => {
    expect(subscriptionMatchesVapid(subscriptionWith(null), KEY)).toBe(true);
  });
  it("recognises the errors getToken throws for a changed key", () => {
    expect(isStaleSubscriptionError({ name: "AbortError" })).toBe(true);
    expect(isStaleSubscriptionError({ code: 20 })).toBe(true);
    expect(isStaleSubscriptionError({ name: "InvalidStateError" })).toBe(true);
    expect(isStaleSubscriptionError(new Error("offline"))).toBe(false);
    expect(isStaleSubscriptionError(undefined)).toBe(false);
  });
});
