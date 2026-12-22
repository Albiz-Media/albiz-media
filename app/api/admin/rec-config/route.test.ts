import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

let role = "ADMIN";
let store: any = null;
const audit: any[] = [];
vi.mock("@/app/lib/auth", () => ({ getAuthUser: async () => (role === "NONE" ? null : { id: 1, role }), unauthorized: () => new Response("{}", { status: 401 }) }));
vi.mock("@/server/admin-auth/session", async () => (await import("@/server/admin-auth/test-support")).fakeAdminSession(() => (role === "NONE" ? null : { id: 1, role })));
vi.mock("@/lib/audit", () => ({ writeAuditLog: async (e: any) => { audit.push(e); }, extractIp: () => "1.1.1.1" }));
vi.mock("@/lib/prisma", () => ({ prisma: {
  adminSetting: {
    findUnique: async () => store,
    upsert: async ({ create }: any) => { store = { key: "rec_config", value: create.value }; return store; },
    deleteMany: async () => { store = null; },
  },
  auditLog: { findMany: async () => [] },
} }));

import { GET, PUT, DELETE } from "./route";
const req = (method: string, body?: any) => new NextRequest("https://app.test/api/admin/rec-config", { method, ...(body ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}) });

beforeEach(() => { role = "ADMIN"; store = null; audit.length = 0; });

describe("/api/admin/rec-config", () => {
  it("is admin-only", async () => {
    role = "NORMAL"; expect((await GET(req("GET"))).status).toBe(401);
    role = "NONE"; expect((await PUT(req("PUT", { override: {} }))).status).toBe(401);
  });
  it("PUT stores a valid override, changes the config version and writes an audit entry", async () => {
    const before = await (await GET(req("GET"))).json();
    const res = await PUT(req("PUT", { override: { freshness: { halfLifeHours: 48 } }, note: "tune" }));
    expect(res.status).toBe(200);
    const after = await res.json();
    expect(after.configVersion).not.toBe(before.configVersion);
    expect(audit[0]).toMatchObject({ action: "ADMIN_SETTINGS_CHANGE", targetType: "rec_config", actorId: 1 });
    expect(audit[0].meta.after).toEqual({ freshness: { halfLifeHours: 48 } });
  });
  it("PUT rejects out-of-range values without saving or auditing", async () => {
    const res = await PUT(req("PUT", { override: { freshness: { halfLifeHours: 99999 } } }));
    expect(res.status).toBe(400); expect(store).toBeNull(); expect(audit.length).toBe(0);
  });
  it("DELETE resets to defaults and is audited", async () => {
    await PUT(req("PUT", { override: { geo: { max: 2 } } }));
    const res = await DELETE(req("DELETE"));
    expect(res.status).toBe(200); expect(store).toBeNull(); expect(audit.length).toBe(2);
  });
});
