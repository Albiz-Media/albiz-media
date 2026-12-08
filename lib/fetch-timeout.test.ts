import { describe, it, expect, vi, afterEach } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { fetchWithTimeout, isTimeout } from "./fetch-timeout";
import { fetchWithRetry } from "./social-auth";

/** A service that never answers; it only reacts to being cancelled. */
const silent = () =>
  vi.fn((_url: string, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
    }),
  );

afterEach(() => vi.unstubAllGlobals());

describe("outside call time limits", () => {
  it("gives up on a silent service", async () => {
    vi.stubGlobal("fetch", silent());
    const error = await fetchWithTimeout("https://x.test", undefined, 20).catch(e => e);
    expect(isTimeout(error)).toBe(true);
  });

  it("passes a normal answer and the request options through", async () => {
    const fetchMock = vi.fn(async () => new Response("ok"));
    vi.stubGlobal("fetch", fetchMock);
    expect(await (await fetchWithTimeout("https://x.test", { method: "POST" })).text()).toBe("ok");
    expect(fetchMock).toHaveBeenCalledWith("https://x.test", expect.objectContaining({ method: "POST" }));
  });

  it("does not repeat a request that timed out", async () => {
    const fetchMock = silent();
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchWithRetry("https://x.test", { method: "POST" }, { timeoutMs: 20, baseDelayMs: 1 })).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("still repeats other network errors, as before", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchMock = vi.fn(async () => {
      throw new TypeError("connection reset");
    });
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchWithRetry("https://x.test", undefined, { baseDelayMs: 1 })).rejects.toThrow("connection reset");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
