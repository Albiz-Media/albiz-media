import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const getAuthUser = vi.hoisted(() => {
  // Read when the routes are first imported
  process.env.APP_URL = "https://app.test";
  process.env.META_APP_ID = "meta-id";
  return vi.fn();
});
vi.mock("@/app/lib/auth", () => ({ getAuthUser }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/social-sync", () => ({ syncTwitterMessages: vi.fn() }));

import { GET as connect } from "./route";
import { GET as callback } from "../../callback/[platform]/route";

const params = () => ({ params: Promise.resolve({ platform: "facebook" }) });

function connectRequest(query = "") {
  return new NextRequest(`https://app.test/api/social/connect/facebook${query}`);
}
function callbackRequest(state: string) {
  return new NextRequest(`https://app.test/api/social/callback/facebook?code=abc&state=${state}`, {
    headers: { cookie: `oauth_state=${state}` },
  });
}
const stateOf = (location: string) => new URL(location).searchParams.get("state")!;

describe("social account linking", () => {
  beforeEach(() => {
    getAuthUser.mockReset();
    vi.unstubAllGlobals();
  });

  it("refuses to start for a signed-out visitor", async () => {
    getAuthUser.mockResolvedValue(null);
    const res = await connect(connectRequest("?userId=1"), params());
    expect(res.headers.get("location")).toContain("msg=sign_in_required");
    expect(res.cookies.get("oauth_state")).toBeUndefined();
  });

  it("uses the signed-in user, ignoring a userId in the address", async () => {
    getAuthUser.mockResolvedValue({ id: 5 });
    const res = await connect(connectRequest("?userId=99"), params());
    const location = res.headers.get("location")!;
    expect(location.startsWith("https://www.facebook.com/")).toBe(true);
    expect(stateOf(location).startsWith("5:facebook:")).toBe(true);
    expect(res.cookies.get("oauth_state")?.value).toBe(stateOf(location));
  });

  it.each([
    ["another user is signed in", { id: 5 }],
    ["nobody is signed in", null],
  ])("saves nothing on return when %s", async (_label, user) => {
    getAuthUser.mockResolvedValue(user);
    const outbound = vi.fn();
    vi.stubGlobal("fetch", outbound);
    const res = await callback(callbackRequest("99:facebook:abc123"), params());
    expect(res.headers.get("location")).toContain("msg=session_mismatch");
    expect(outbound).not.toHaveBeenCalled();
  });

  it("continues to the token exchange for the matching user", async () => {
    getAuthUser.mockResolvedValue({ id: 5 });
    const outbound = vi.fn().mockRejectedValue(new Error("stop here"));
    vi.stubGlobal("fetch", outbound);
    const res = await callback(callbackRequest("5:facebook:abc123"), params());
    expect(outbound).toHaveBeenCalled();
    expect(res.headers.get("location")).not.toContain("session_mismatch");
  });
});
