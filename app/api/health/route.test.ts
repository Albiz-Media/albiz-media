import { describe, expect, it, vi } from "vitest";

const query = vi.fn();
vi.mock("@/lib/prisma", () => ({
  prisma: { $queryRaw: () => query(), adminSetting: { findMany: async () => [] } },
}));

import { GET } from "./route";

describe("GET /api/health", () => {
  it("answers 200 when the database does", async () => {
    query.mockResolvedValueOnce([]);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "ok", database: "ok" });
  });

  it("answers 503 without error details when it does not", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    query.mockRejectedValueOnce(new Error("password authentication failed for user albiz"));
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "error", database: "down" });
  });
});
