import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

const who = { current: null as null | { id: number; role: string } };
const seen: unknown[] = [];

vi.mock("@/app/lib/auth", () => ({
  getAuthUser: vi.fn(async () => who.current),
  unauthorized: () => new Response(null, { status: 401 }),
}));
vi.mock("@/lib/prisma", () => {
  const record = (result: unknown) => vi.fn(async (args: unknown) => { seen.push(args); return result; });
  return {
    prisma: {
      editorActivity: { findMany: record([]), count: record(0) },
      editorPreferences: { upsert: record({}) },
      editorNoteTemplate: { findMany: record([]), create: record({}), findUnique: record({ editorId: 999 }), delete: record({}) },
    },
  };
});

import { GET as activity } from "./activity/route";
import { GET as preferences, PUT as savePreferences } from "./preferences/route";
import { GET as templates, POST as addTemplate } from "./templates/route";
import { DELETE as removeTemplate } from "./templates/[id]/route";

const req = (method = "GET", body?: object) =>
  new NextRequest("http://x/api/editor", { method, body: body && JSON.stringify(body) });
const calls = [
  () => activity(req()),
  () => preferences(req()),
  () => savePreferences(req("PUT", { notifyOnSubmit: true })),
  () => templates(req()),
  () => addTemplate(req("POST", { text: "note" })),
];

describe("editor settings access", () => {
  it.each(["ADMIN", "EDITOR"])("lets %s use them, limited to their own records", async role => {
    who.current = { id: 5, role };
    seen.length = 0;
    for (const call of calls) expect((await call()).status).toBe(200);
    for (const args of seen) expect(JSON.stringify(args)).toContain('"editorId":5');
  });

  it("does not let an admin delete someone else's template", async () => {
    who.current = { id: 5, role: "ADMIN" };
    const res = await removeTemplate(req("DELETE"), { params: Promise.resolve({ id: "1" }) });
    expect(res.status).toBe(404);
  });

  it.each(["AUTHOR", "CIRCLE", "UPLOADER"])("still refuses %s", async role => {
    who.current = { id: 5, role };
    for (const call of calls) expect((await call()).status).toBe(403);
  });

  it("still refuses visitors who are not signed in", async () => {
    who.current = null;
    for (const call of calls) expect((await call()).status).toBe(401);
  });
});
