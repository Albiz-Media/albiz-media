import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

const who = { current: null as null | { id: number; role: string } };
const { findFirst } = vi.hoisted(() => ({
  findFirst: vi.fn(async ({ where }) => (where.userId === 5 && where.status === "PENDING" ? { id: 1 } : null)),
}));
vi.mock("@/app/lib/auth", () => ({
  getAuthUser: vi.fn(async () => who.current),
  unauthorized: () => new Response(null, { status: 401 }),
}));
vi.mock("@/lib/prisma", () => ({ prisma: { circleUpgradeRequest: { findFirst } } }));

import { GET } from "./route";
const call = () => GET(new NextRequest("http://x/api/circle-upgrade/status"));

describe("own Circle request status", () => {
  it("reports a waiting request", async () => {
    who.current = { id: 5, role: "NORMAL" };
    expect(await (await call()).json()).toEqual({ role: "NORMAL", pending: true });
  });
  it("reports none for another member", async () => {
    who.current = { id: 6, role: "NORMAL" };
    expect(await (await call()).json()).toEqual({ role: "NORMAL", pending: false });
  });
  it("refuses visitors who are not signed in", async () => {
    who.current = null;
    expect((await call()).status).toBe(401);
  });
});
