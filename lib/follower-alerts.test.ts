import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const h = vi.hoisted(() => ({ push: vi.fn(), email: vi.fn(), storyEmail: vi.fn(), queryRaw: vi.fn(), publishMany: vi.fn() }));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $queryRaw: h.queryRaw,
    $executeRaw: vi.fn(async () => 0),
    $transaction: vi.fn(async () => ({ id: 9, userId: 1, imageUrl: "x.png" })),
    post: { create: vi.fn(async () => ({ id: 7, userId: 1, type: "POST", tags: [] })), findMany: vi.fn(async () => []) },
    user: {
      findUnique: vi.fn(async () => ({ role: "CIRCLE", name: "Author", handle: "author", avatar: "", countryCode: "AE" })),
      findMany: vi.fn(async () => []),
    },
  },
}));
vi.mock("@/app/lib/auth", () => ({ getAuthUser: vi.fn(async () => ({ id: 1, role: "CIRCLE" })), unauthorized: vi.fn() }));
vi.mock("@/lib/blob-storage", () => ({ blobStorageService: { resolveMediaUrl: (v: string | null) => v } }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ allowed: true })) }));
vi.mock("@/lib/circle-email-service", () => ({
  sendNewPostEmail: h.email,
  sendNewStoryEmail: h.storyEmail,
  sendStoryLikeEmail: vi.fn(),
}));
vi.mock("@/lib/fcm-send", () => ({ sendPushToUser: h.push }));
vi.mock("@/lib/editor-workflow", () => ({ transitionPostState: vi.fn() }));
vi.mock("@/lib/editor-assignment", () => ({ autoAssignEditor: vi.fn() }));
vi.mock("@/lib/realtime-publish", () => ({ publishToUser: vi.fn(), publishToUsers: h.publishMany }));

import { sendInBatches } from "./follower-alerts";
import { POST } from "@/app/api/posts/route";
import { POST as publishStory } from "@/app/api/stories/route";

const tick = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => vi.clearAllMocks());

describe("sendInBatches", () => {
  it("sends to everyone exactly once, never more than one group at a time", async () => {
    let running = 0;
    let most = 0;
    const sent: number[] = [];
    await sendInBatches("t", Array.from({ length: 23 }, (_, i) => i), 5, async (n) => {
      most = Math.max(most, ++running);
      await tick();
      running--;
      sent.push(n);
    });
    expect(most).toBe(5);
    expect([...sent].sort((a, b) => a - b)).toEqual(Array.from({ length: 23 }, (_, i) => i));
  });

  it("carries on after failures and reports how many", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const send = vi.fn((n: number) => {
      if (n % 2 === 0) throw new Error("no");
      return Promise.resolve();
    });
    await sendInBatches("t", [0, 1, 2, 3, 4], 2, send);
    expect(send).toHaveBeenCalledTimes(5);
    expect(error).toHaveBeenCalledWith("t: 3 of 5 sends failed");
    error.mockRestore();
  });
});

describe("publishing a Circle post", () => {
  it("replies without waiting for the sends, then alerts each follower once", async () => {
    h.queryRaw.mockImplementation(async (strings: TemplateStringsArray) => {
      const sql = Array.from(strings).join(" ");
      if (!sql.includes("UserFollow")) return [];
      if (sql.includes('INSERT INTO "Notification"')) return [{ recipientId: 100 }, { recipientId: 101 }];
      if (sql.includes("u.email, u.name")) return [{ email: "a@example.com", name: "A" }, { email: "b@example.com", name: "B" }];
      return Array.from({ length: 120 }, (_, i) => ({ id: 100 + i }));
    });
    let release!: () => void;
    const blocked = new Promise<void>((r) => (release = r));
    h.push.mockImplementation(() => blocked);

    const res = await POST(
      new NextRequest("https://app.test/api/posts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: "post", content: "hello" }),
      }),
    );
    expect(res.status).toBe(200); // although no push has finished
    await tick();
    expect(h.push).toHaveBeenCalledTimes(50); // first group only
    // Open apps of exactly the followers who got a "new post" row are told to refetch the bell.
    expect(h.publishMany).toHaveBeenCalledWith([100, 101], "notification:new", {});
    expect(h.email).toHaveBeenCalledTimes(2); // emails do not wait for pushes

    release();
    await vi.waitFor(() => expect(h.push).toHaveBeenCalledTimes(120));
    expect(new Set(h.push.mock.calls.map((c) => c[0])).size).toBe(120);
    expect(h.push.mock.calls[0][1]).toMatchObject({ title: "Author posted a new update", url: "/?post=7", body: "hello" });
    expect(h.email.mock.calls.map((c) => c[0].recipientEmail)).toEqual(["a@example.com", "b@example.com"]);
  });
});

describe("publishing a Circle story", () => {
  it("alerts each follower once by push and email", async () => {
    h.queryRaw.mockImplementation(async (strings: TemplateStringsArray) => {
      const sql = Array.from(strings).join(" ");
      if (!sql.includes("UserFollow")) return [];
      return sql.includes("u.email, u.name") ? [{ email: "a@example.com", name: "A" }] : [{ id: 100 }, { id: 101 }];
    });
    h.push.mockResolvedValue(undefined);

    const res = await publishStory(
      new NextRequest("https://app.test/api/stories", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ imageUrl: "x.png" }),
      }),
    );
    expect(res.status).toBeLessThan(300);
    await vi.waitFor(() => expect(h.push).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(h.storyEmail).toHaveBeenCalledTimes(1));
    expect(h.push.mock.calls[0][1]).toMatchObject({ title: "Author posted a new story", url: "/?story=1" });
  });
});
