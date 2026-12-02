import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { api } from "@/app/lib/api";

// UX-38: follow/unfollow/like/save used to resolve on every HTTP error, which
// is why no optimistic rollback in the app ever ran. These lock in the
// rejection contract the rollbacks depend on.

const originalFetch = global.fetch;

function respondWith(status: number, body: unknown) {
  const mock = vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response);
  global.fetch = mock as unknown as typeof fetch;
  return mock;
}

describe("api optimistic mutations", () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => {
    global.fetch = originalFetch;
  });

  describe("follow / unfollow", () => {
    it("resolves with the body on success", async () => {
      respondWith(200, { success: true, action: "followed" });
      await expect(api.follow(1, 2)).resolves.toEqual({ success: true, action: "followed" });
    });

    it("rejects when the follow rate limiter answers 429, keeping its message", async () => {
      respondWith(429, { error: "Too many requests. Please slow down." });
      await expect(api.follow(1, 2)).rejects.toThrow("Too many requests. Please slow down.");
    });

    it("carries the HTTP status on the error so callers can branch on it", async () => {
      respondWith(429, { error: "Slow down" });
      await api.follow(1, 2).then(
        () => expect.unreachable("expected a rejection"),
        (error: Error & { status?: number }) => expect(error.status).toBe(429)
      );
    });

    it("rejects on a server error", async () => {
      respondWith(500, { error: "Internal server error" });
      await expect(api.unfollow(1, 2)).rejects.toThrow("Internal server error");
    });

    it("still rejects when the error body is not JSON", async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 502,
        json: async () => {
          throw new Error("not json");
        },
      } as unknown as Response) as unknown as typeof fetch;

      await expect(api.follow(1, 2)).rejects.toThrow(/502/);
    });
  });

  describe("likePost", () => {
    it("resolves with the like count on success", async () => {
      respondWith(200, { likes: 7 });
      await expect(api.likePost(3, "like", 1)).resolves.toEqual({ likes: 7 });
    });

    it("rejects on failure so the caller can un-highlight the heart", async () => {
      respondWith(401, { error: "Unauthorized" });
      await expect(api.likePost(3, "like", 1)).rejects.toThrow("Unauthorized");
    });
  });

  describe("savePost / unsavePost / saveShort", () => {
    it("resolves on success", async () => {
      respondWith(200, { success: true });
      await expect(api.savePost(5)).resolves.toEqual({ success: true });
    });

    it("rejects with a 401 status so the save control can open the auth modal", async () => {
      respondWith(401, { error: "Unauthorized" });
      await api.savePost(5).then(
        () => expect.unreachable("expected a rejection"),
        (error: Error & { status?: number }) => expect(error.status).toBe(401)
      );
    });

    it("rejects when unsaving fails", async () => {
      respondWith(500, { error: "Internal server error" });
      await expect(api.unsavePost(5)).rejects.toThrow("Internal server error");
    });

    it("rejects when saving a short fails", async () => {
      respondWith(500, { error: "Internal server error" });
      await expect(api.saveShort(9)).rejects.toThrow("Internal server error");
    });
  });
});
