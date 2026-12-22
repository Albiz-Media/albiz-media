import { describe, expect, it } from "vitest";
import { placePanel } from "./Floating";

const view = { width: 1280, height: 800 };
const anchorAt = (top: number, left = 500, h = 28, w = 200) => ({ top, bottom: top + h, left, right: left + w, width: w });

describe("placePanel", () => {
  it("opens below when there is room", () => {
    const p = placePanel(anchorAt(100), { width: 340, height: 400 }, view, "bottom", "start");
    expect(p.side).toBe("bottom");
    expect(p.top).toBe(134);
    expect(p.maxHeight).toBeGreaterThanOrEqual(400);
  });

  it("flips above when the space below is too small and above is bigger", () => {
    const p = placePanel(anchorAt(600), { width: 340, height: 400 }, view, "bottom", "start");
    expect(p.side).toBe("top");
    expect(p.top + 400).toBe(600 - 6);
  });

  it("stays on the larger side and scrolls inside when neither side fits", () => {
    const p = placePanel(anchorAt(300), { width: 340, height: 900 }, view, "bottom", "start");
    expect(p.side).toBe("bottom");
    expect(p.maxHeight).toBe(800 - 328 - 6 - 12);
    expect(p.top + p.maxHeight).toBeLessThanOrEqual(800 - 12);
  });

  it("keeps a 12 px margin from the window edges", () => {
    const right = placePanel(anchorAt(100, 1100), { width: 340, height: 200 }, view, "bottom", "start");
    expect(right.left + 340).toBe(1280 - 12);
    const narrow = placePanel(anchorAt(100, 4), { width: 340, height: 200 }, { width: 320, height: 640 }, "bottom", "start");
    expect(narrow.left).toBe(12);
  });

  it("stretch matches the anchor width", () => {
    const p = placePanel(anchorAt(500, 340, 44, 600), { width: 100, height: 60 }, view, "top", "stretch");
    expect(p.side).toBe("top");
    expect(p.width).toBe(600);
    expect(p.left).toBe(340);
  });
});
