import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ after: vi.fn(), send: vi.fn() }));
vi.mock("next/server", () => ({ after: h.after }));
vi.mock("@/lib/fcm-send", () => ({ sendPushToUser: h.send }));

import { pushLater } from "./push-later";

const payload = { title: "t", body: "b", kind: "FOLLOW" as const };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("pushLater", () => {
  it("hands the work to after() and does not send inline", () => {
    pushLater(4, payload);
    expect(h.after).toHaveBeenCalledTimes(1);
    expect(h.send).not.toHaveBeenCalled();
  });

  it("sends when after() runs the work", async () => {
    h.send.mockResolvedValue({});
    pushLater(4, payload);
    await h.after.mock.calls[0][0]();
    expect(h.send).toHaveBeenCalledWith(4, payload);
  });

  it("runs straight away outside a request, where after() throws", async () => {
    h.after.mockImplementationOnce(() => {
      throw new Error("outside request scope");
    });
    h.send.mockResolvedValue({});
    expect(() => pushLater(4, payload)).not.toThrow();
    await Promise.resolve();
    expect(h.send).toHaveBeenCalledWith(4, payload);
  });

  it("never throws when sending fails", async () => {
    h.send.mockRejectedValue(new Error("boom"));
    pushLater(4, payload);
    await expect(h.after.mock.calls[0][0]()).resolves.toBeUndefined();
  });
});
