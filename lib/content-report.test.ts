import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  findFirst: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  postUpdate: vi.fn(),
  notifyAdmin: vi.fn(),
  logActivity: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    contentReport: { findFirst: mocks.findFirst, create: mocks.create, update: mocks.update },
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
    mocks.create.mockResolvedValue({ id: "r1" });
    mocks.update.mockResolvedValue({ id: "r1" });
  });

  it("records the report and alerts admins without hiding the post", async () => {
    mocks.findFirst.mockResolvedValue(null);
    await fileContentReport(input);
    expect(mocks.findFirst.mock.calls[0][0].where).toEqual({ postId: 7, reporterId: 3, commentId: null });
    expect(mocks.create).toHaveBeenCalledOnce();
    expect(mocks.notifyAdmin).toHaveBeenCalledOnce();
    expect(mocks.postUpdate).not.toHaveBeenCalled();
  });

  it("does not alert admins twice while the report is still waiting", async () => {
    mocks.findFirst.mockResolvedValue({ id: "r1", status: "PENDING" });
    await fileContentReport(input);
    expect(mocks.update).toHaveBeenCalledOnce();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.notifyAdmin).not.toHaveBeenCalled();
  });

  it("reopens a dismissed report and alerts admins again", async () => {
    mocks.findFirst.mockResolvedValue({ id: "r1", status: "DISMISSED" });
    await fileContentReport(input);
    expect(mocks.update.mock.calls[0][0].data.status).toBe("PENDING");
    expect(mocks.notifyAdmin).toHaveBeenCalledOnce();
  });

  it("files a report about one comment under its own key and says which comment", async () => {
    mocks.findFirst.mockResolvedValue(null);
    await fileContentReport({ ...input, comment: { id: 55, text: "Some   rude\nwords" } });
    expect(mocks.findFirst.mock.calls[0][0].where).toEqual({ postId: 7, reporterId: 3, commentId: 55 });
    expect(mocks.create.mock.calls[0][0].data).toMatchObject({ postId: 7, commentId: 55 });
    const alert = mocks.notifyAdmin.mock.calls[0][0];
    expect(alert.title).toBe("Comment reported");
    expect(alert.message).toContain('"Some rude words"');
    expect(alert.metadata).toMatchObject({ postId: 7, commentId: 55 });
  });
});
