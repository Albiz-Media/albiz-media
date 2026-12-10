import { describe, it, expect, vi, beforeEach } from "vitest";

const create = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({ prisma: { job: { create } } }));
vi.mock("@prisma/client", () => ({ Prisma: {} }));

import { enqueue } from "./job-queue";

const email = { to: "a@example.com", subject: "s", html: "h", templateKey: "t" };

describe("enqueue", () => {
  beforeEach(() => {
    let n = 0;
    create.mockReset();
    create.mockImplementation(async () => ({ id: `job-${++n}` }));
  });

  it("saves every job of the same type queued at the same time", async () => {
    const ids = await Promise.all(Array.from({ length: 10 }, () => enqueue("send-email", email)));
    expect(create).toHaveBeenCalledTimes(10);
    expect(ids.every(Boolean)).toBe(true);
  });

  it("still skips a concurrent duplicate that has the same idempotency key", async () => {
    const opts = { idempotencyKey: "same" };
    const ids = await Promise.all([enqueue("send-email", email, opts), enqueue("send-email", email, opts)]);
    expect(create).toHaveBeenCalledTimes(1);
    expect(ids).toEqual(["job-1", ""]);
  });
});
