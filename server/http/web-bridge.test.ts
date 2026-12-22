import { NextRequest, NextResponse } from "next/server";
import { describe, expect, it, vi } from "vitest";

// next-auth cannot be imported in the test runner; the cookie path is not what is tested here.
vi.mock("@/auth", () => ({ auth: async () => null }));

import { getAuthUser } from "@/app/lib/auth";
import { ApiError } from "./errors";
import { bridgedWebUser, callWebRoute, throwIfWebFailed, type WebUser } from "./web-bridge";

const maya: WebUser = { id: 42, role: "NORMAL", canPost: false, banned: false, handle: "maya", name: "Maya", email: "m@x.test", sessionVersion: 1 };

describe("callWebRoute", () => {
  it("runs a website handler as the given person, and only during that call", async () => {
    expect(bridgedWebUser()).toBeNull();
    const handler = async (request: NextRequest) => {
      const user = await getAuthUser(request);
      const body = await request.json();
      return NextResponse.json({ userId: user?.id, mode: request.nextUrl.searchParams.get("mode"), body });
    };
    const answer = await callWebRoute(maya, handler, { method: "POST", path: "/api/feed", query: { mode: "trending", empty: "" }, body: { a: 1 } });
    expect(answer).toEqual({ status: 200, json: { userId: 42, mode: "trending", body: { a: 1 } }, retryAfter: null });
    expect(bridgedWebUser()).toBeNull();
  });

  it("passes path params and tolerates an answer that is not JSON", async () => {
    const handler = async (_request: NextRequest, context: { params: Promise<{ id: string }> }) =>
      new Response(`id=${(await context.params).id}`, { status: 502 });
    const answer = await callWebRoute(maya, handler, { path: "/api/posts/7/like", params: { id: "7" } });
    expect(answer).toEqual({ status: 502, json: null, retryAfter: null });
  });

  it("without the bridge, getAuthUser still reads the web sign-in (none here)", async () => {
    expect(await getAuthUser()).toBeNull();
  });
});

describe("throwIfWebFailed", () => {
  const fails = (status: number, json: unknown = {}, retryAfter: string | null = null) => {
    try {
      throwIfWebFailed({ status, json, retryAfter });
      return null;
    } catch (error) {
      return error as ApiError;
    }
  };

  it("lets success through", () => {
    expect(fails(200)).toBeNull();
    expect(fails(201)).toBeNull();
  });

  it("maps website failures to mobile codes, keeping a short website sentence", () => {
    expect(fails(400, { error: "Invalid followingId" })).toMatchObject({ code: "VALIDATION_FAILED", message: "Invalid followingId" });
    expect(fails(409)).toMatchObject({ code: "VALIDATION_FAILED" });
    expect(fails(401)).toMatchObject({ code: "UNAUTHORIZED" });
    expect(fails(403, { error: "Forbidden" })).toMatchObject({ code: "FORBIDDEN", message: "Forbidden" });
    expect(fails(404, { error: "Post not found" })).toMatchObject({ code: "NOT_FOUND", message: "This isn't here any more." });
  });

  it("keeps Retry-After on 429", () => {
    const error = fails(429, { error: "Too many requests." }, "41.2");
    expect(error).toMatchObject({ code: "RATE_LIMITED", headers: { "Retry-After": "42" } });
  });

  it("a server failure is a plain error, so the app gets INTERNAL_ERROR and the log gets the details", () => {
    const error = fails(500, { error: "boom" });
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(ApiError);
  });
});
