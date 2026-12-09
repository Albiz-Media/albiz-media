import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  upsert: vi.fn(),
  postUpdate: vi.fn(),
  notifyAdmin: vi.fn(),
  logActivity: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    contentReport: { findUnique: mocks.findUnique, upsert: mocks.upsert },
    post: { update: mocks.postUpdate },
  },
}));
vi.mock("@/lib/admin-notifier", () => ({ notifyAdmin: mocks.notifyAdmin }));
vi.mock("@/lib/activity-logger", () => ({ logActivity: mocks.logActivity }));

import { fileContentReport } from "./content-report";

const input = { post: { id: 7, title: "Hello" }, reporterId: 3, reason: "Spam" };

describe("fileContentReport", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.upsert.mockResolvedValue({ id: "r1" });
  });

  it("records the report and alerts admins without hiding the post", async () => {
    mocks.findUnique.mockResolvedValue(null);
    await fileContentReport(input);
    expect(mocks.upsert).toHaveBeenCalledOnce();
    expect(mocks.notifyAdmin).toHaveBeenCalledOnce();
    expect(mocks.postUpdate).not.toHaveBeenCalled();
  });

  it("does not alert admins twice while the report is still waiting", async () => {
    mocks.findUnique.mockResolvedValue({ status: "PENDING" });
    await fileContentReport(input);
    expect(mocks.upsert).toHaveBeenCalledOnce();
    expect(mocks.notifyAdmin).not.toHaveBeenCalled();
  });

  it("reopens a dismissed report and alerts admins again", async () => {
    mocks.findUnique.mockResolvedValue({ status: "DISMISSED" });
    await fileContentReport(input);
    expect(mocks.upsert.mock.calls[0][0].update.status).toBe("PENDING");
    expect(mocks.notifyAdmin).toHaveBeenCalledOnce();
  });
});
