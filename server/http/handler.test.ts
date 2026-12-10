import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { z } from "zod";

const { findUnique } = vi.hoisted(() => ({ findUnique: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { adminSetting: { findUnique } } }));

import { GET as getConfig } from "@/app/api/mobile/v1/config/route";
import { _resetAppConfigCache, DEFAULT_APP_CONFIG } from "@/server/services/app-config";
import { ApiError } from "./errors";
import { mobileRoute } from "./handler";
import { ok } from "./respond";
import { readJson } from "./validate";

const context = { params: Promise.resolve({} as Record<string, never>) };

function request(headers: Record<string, string> = {}, body?: string) {
  return new NextRequest("https://albizmedia.com/api/mobile/v1/test", {
    method: body === undefined ? "GET" : "POST",
    headers,
    body,
  });
}

const client = (build: number) => ({ "x-client-info": `build=${build}; platform=android` });

beforeEach(() => {
  vi.restoreAllMocks();
  findUnique.mockReset().mockResolvedValue(null);
  _resetAppConfigCache();
});

describe("mobileRoute", () => {
  const route = mobileRoute(async () => ok({ hello: "world" }));

  it("wraps success in data and sends a request id", async () => {
    const response = await route(request({ "x-request-id": "abc-12345" }), context);
    expect(await response.json()).toEqual({ data: { hello: "world" } });
    expect(response.headers.get("X-Request-Id")).toBe("abc-12345");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("replaces a request id it cannot trust", async () => {
    const response = await route(request({ "x-request-id": "bad id!" }), context);
    expect(response.headers.get("X-Request-Id")).not.toBe("bad id!");
  });

  it("answers an ApiError with its status and code", async () => {
    const failing = mobileRoute(async () => {
      throw new ApiError("EMAIL_NOT_VERIFIED", "Please verify your email.");
    });
    const response = await failing(request({ "x-request-id": "abc-12345" }), context);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: { code: "EMAIL_NOT_VERIFIED", message: "Please verify your email.", requestId: "abc-12345" },
    });
  });

  it("never shows an unexpected error to the app", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = mobileRoute(async () => {
      throw new Error("password column is missing");
    });
    const response = await failing(request(), context);
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("password column");
  });

  it("refuses a build below the minimum with 426", async () => {
    findUnique.mockResolvedValue({ value: { android: { minSupportedBuild: 5 } } });
    const response = await route(request(client(4)), context);
    expect(response.status).toBe(426);
    expect((await response.json()).error.code).toBe("UPGRADE_REQUIRED");
    expect((await route(request(client(5)), context)).status).toBe(200);
  });

  it("lets the app in when the database cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    findUnique.mockRejectedValue(new Error("down"));
    expect((await route(request(client(1)), context)).status).toBe(200);
  });
});

describe("readJson", () => {
  const schema = z.object({ email: z.email() });
  const route = mobileRoute(async ({ request: incoming }) => ok(await readJson(incoming, schema)));

  it("returns the checked body", async () => {
    const response = await route(request({}, JSON.stringify({ email: "a@b.com" })), context);
    expect(await response.json()).toEqual({ data: { email: "a@b.com" } });
  });

  it("names the field that is wrong", async () => {
    const response = await route(request({}, JSON.stringify({ email: "nope" })), context);
    expect(response.status).toBe(400);
    expect((await response.json()).error.fields).toHaveProperty("email");
  });

  it("refuses text that is not JSON", async () => {
    const response = await route(request({}, "{oops"), context);
    expect((await response.json()).error.code).toBe("VALIDATION_FAILED");
  });
});

describe("GET /config", () => {
  it("returns the defaults when nothing is stored", async () => {
    const response = await getConfig(request(), context);
    expect(await response.json()).toEqual({ data: DEFAULT_APP_CONFIG });
  });

  it("answers an old build, so it can learn that it must update", async () => {
    findUnique.mockResolvedValue({ value: { android: { minSupportedBuild: 9, latestBuild: 9 } } });
    const response = await getConfig(request(client(1)), context);
    expect(response.status).toBe(200);
    expect((await response.json()).data.android.minSupportedBuild).toBe(9);
  });

  it("keeps the defaults for a stored value that is broken", async () => {
    findUnique.mockResolvedValue({ value: { ios: { minSupportedBuild: "five" } } });
    const response = await getConfig(request(), context);
    expect((await response.json()).data.ios).toEqual(DEFAULT_APP_CONFIG.ios);
  });
});
