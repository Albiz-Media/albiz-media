import { describe, it, expect } from "vitest";
import { serializeJsonLd } from "./json-ld";

describe("serializeJsonLd", () => {
  const value = { name: "</script><script>alert(1)</script>", bio: "<!-- a < b" };

  it("leaves no character that can open or close a tag", () => {
    expect(serializeJsonLd(value)).not.toContain("<");
  });

  it("keeps the original data when parsed", () => {
    expect(JSON.parse(serializeJsonLd(value))).toEqual(value);
  });
});
