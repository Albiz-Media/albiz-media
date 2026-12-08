import { describe, it, expect } from "vitest";
import { matchesFileSignature } from "./file-signature";

const bytes = (...parts: (number[] | string)[]) => Buffer.concat(parts.map(p => Buffer.from(p as any)));
const jpeg = bytes([0xff, 0xd8, 0xff, 0xe0], "data");
const png = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "data");
const pdf = bytes("%PDF-1.7 data");

describe("matchesFileSignature", () => {
  it.each([
    [jpeg, "image/jpeg"],
    [jpeg, "image/jpg"],
    [png, "image/png"],
    [pdf, "application/pdf"],
    [bytes("  ", "%PDF-1.4"), "application/pdf"],
  ])("accepts a genuine file (%#)", (file, type) => {
    expect(matchesFileSignature(file, type)).toBe(true);
  });

  it.each([
    [bytes("<html><script>x</script>"), "image/png"],
    [bytes("<html><script>x</script>"), "application/pdf"],
    [png, "image/jpeg"],
    [jpeg, "image/png"],
    [bytes("RIFF....WEBP"), "image/jpeg"],
    [Buffer.alloc(0), "image/png"],
    [jpeg, "text/html"],
  ])("refuses a mismatch (%#)", (file, type) => {
    expect(matchesFileSignature(file, type)).toBe(false);
  });
});
