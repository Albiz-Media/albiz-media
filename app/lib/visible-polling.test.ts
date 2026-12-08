import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/app/lib/capacitor", () => ({ isNative: false }));

import { startVisiblePolling } from "./visible-polling";

let fakeDocument: EventTarget & { hidden: boolean };
const setHidden = (hidden: boolean) => {
  fakeDocument.hidden = hidden;
  fakeDocument.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  vi.useFakeTimers();
  fakeDocument = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal("document", fakeDocument);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("polling only while the tab is visible", () => {
  it("keeps the same timing while visible", () => {
    const refresh = vi.fn();
    startVisiblePolling(refresh, 15_000);
    vi.advanceTimersByTime(60_000);
    expect(refresh).toHaveBeenCalledTimes(4);
  });

  it("stops while hidden and refreshes at once on return", () => {
    const refresh = vi.fn();
    startVisiblePolling(refresh, 15_000);
    setHidden(true);
    vi.advanceTimersByTime(600_000);
    expect(refresh).not.toHaveBeenCalled();
    setHidden(false);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("does nothing after being stopped", () => {
    const refresh = vi.fn();
    startVisiblePolling(refresh, 15_000)();
    setHidden(true);
    setHidden(false);
    vi.advanceTimersByTime(60_000);
    expect(refresh).not.toHaveBeenCalled();
  });
});
