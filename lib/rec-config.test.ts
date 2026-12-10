import { describe, it, expect } from "vitest";

import { validateOverride } from "./rec-config";
describe("validateOverride (admin writes)", () => {
  it("accepts in-range values", () => {
    expect(validateOverride({ freshness: { halfLifeHours: 48 } })).toEqual({ clean: { freshness: { halfLifeHours: 48 } }, errors: [] });
  });
  it("reports every bad value and unknown key, keeps the good ones", () => {
    const r = validateOverride({ freshness: { halfLifeHours: 99999, nope: 1 }, bogus: { a: 1 }, geo: { max: 2 } });
    expect(r.clean).toEqual({ geo: { max: 2 } });
    expect(r.errors.length).toBe(3);
  });
  it("rejects non-objects and non-numbers", () => {
    expect(validateOverride(null).errors.length).toBe(1);
    expect(validateOverride({ geo: { max: "2" } }).errors.length).toBe(1);
  });
});
