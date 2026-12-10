import { describe, it, expect } from "vitest";
import { extractTags, sanitizeTags, normalizeCountry } from "./short-meta";

describe("short-meta", () => {
  it("extracts lower-cased unique hashtags", () => {
    expect(extractTags("Great #Cooking tips", "more #cooking and #Food2")).toEqual(["cooking", "food2"]);
  });
  it("ignores url fragments, entities and single chars", () => {
    expect(extractTags("see http://a.com/#top &#39; #a")).toEqual([]);
  });
  it("caps at 10", () => {
    const t = Array.from({ length: 15 }, (_, i) => `#tag${i}`).join(" ");
    expect(extractTags(t)).toHaveLength(10);
  });
  it("sanitizes explicit tags", () => {
    expect(sanitizeTags(["#Foo", "foo", "bad tag", 5, "ok_1"])).toEqual(["foo", "ok_1"]);
    expect(sanitizeTags("x")).toBeNull();
  });
  it("normalizes country", () => {
    expect(normalizeCountry(" in ")).toBe("IN");
    expect(normalizeCountry("IND")).toBeNull();
    expect(normalizeCountry(null)).toBeNull();
  });
});
