import { SignJWT } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { signAccessToken, signChallengeToken, verifyAccessToken, verifyChallengeToken } from "./tokens";
import { describeUserAgent } from "./user-agent";

const SECRET = "test-mobile-secret-that-is-long-enough";
const claims = { userId: 7, sessionId: "s1", sessionVersion: 2 };

beforeAll(() => {
  process.env.MOBILE_AUTH_SECRET = SECRET;
});

describe("mobile tokens", () => {
  it("reads back an access token", async () => {
    const { token } = await signAccessToken(claims);
    expect(await verifyAccessToken(token)).toEqual(claims);
  });

  it("never accepts one kind of token as the other", async () => {
    expect(await verifyChallengeToken((await signAccessToken(claims)).token)).toBeNull();
    expect(await verifyAccessToken(await signChallengeToken(7, 2))).toBeNull();
  });

  it("refuses an expired token and one signed with another secret", async () => {
    const forge = (secret: string, expiry: string) =>
      new SignJWT({ sid: "s1", sv: 2 })
        .setProtectedHeader({ alg: "HS256" })
        .setSubject("7")
        .setIssuer("albiz")
        .setAudience("albiz-mobile")
        .setExpirationTime(expiry)
        .sign(new TextEncoder().encode(secret));
    expect(await verifyAccessToken(await forge(SECRET, "1h"))).not.toBeNull();
    expect(await verifyAccessToken(await forge(SECRET, "-1s"))).toBeNull();
    expect(await verifyAccessToken(await forge("x".repeat(40), "1h"))).toBeNull();
    expect(await verifyAccessToken("not-a-token")).toBeNull();
  });
});

describe("describeUserAgent", () => {
  it.each([
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36", "Chrome", "macOS"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Edg/140.0", "Edge", "Windows"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1", "Safari", "iOS"],
    ["Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36", "Chrome", "Android"],
    ["", null, null],
  ])("names %s", (agent, browser, os) => {
    expect(describeUserAgent(agent)).toEqual({ browser, os });
  });
});
