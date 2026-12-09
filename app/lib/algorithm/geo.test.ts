import { describe, it, expect } from "vitest";
import { passesGeoFilter, countryFactor } from "./geo";
import { COUNTRY_MATCH_BOOST, REGION_MATCH_BOOST } from "./signals";

describe("passesGeoFilter (characterization)", () => {
  it("GLOBAL and unset scope always pass", () => {
    expect(passesGeoFilter({ contentScope: "GLOBAL" }, null)).toBe(true);
    expect(passesGeoFilter({}, "IN")).toBe(true);
  });
  it("LOCAL needs the same country, case-insensitive", () => {
    expect(passesGeoFilter({ contentScope: "LOCAL", countryCode: "in" }, "IN")).toBe(true);
    expect(passesGeoFilter({ contentScope: "LOCAL", countryCode: "IN" }, "PK")).toBe(false);
  });
  it("LOCAL/REGIONAL without a viewer or post country is excluded", () => {
    expect(passesGeoFilter({ contentScope: "LOCAL", countryCode: "IN" }, null)).toBe(false);
    expect(passesGeoFilter({ contentScope: "LOCAL", countryCode: null }, "IN")).toBe(false);
    expect(passesGeoFilter({ contentScope: "REGIONAL", countryCode: null }, "IN")).toBe(false);
  });
  it("REGIONAL passes within the same region only", () => {
    expect(passesGeoFilter({ contentScope: "REGIONAL", countryCode: "IN" }, "PK")).toBe(true);
    expect(passesGeoFilter({ contentScope: "REGIONAL", countryCode: "IN" }, "SG")).toBe(false);
  });
});

describe("countryFactor (characterization)", () => {
  it("is neutral without both countries", () => {
    expect(countryFactor({ countryCode: null }, "IN")).toBe(1);
    expect(countryFactor({ countryCode: "IN" }, null)).toBe(1);
  });
  it("boosts same country, scaled by local multiplier", () => {
    expect(countryFactor({ countryCode: "in" }, "IN")).toBe(COUNTRY_MATCH_BOOST);
    expect(countryFactor({ countryCode: "IN" }, "IN", 2)).toBe(COUNTRY_MATCH_BOOST * 2);
  });
  it("boosts same region only for REGIONAL scope", () => {
    expect(countryFactor({ countryCode: "IN", contentScope: "REGIONAL" }, "PK")).toBe(REGION_MATCH_BOOST);
    expect(countryFactor({ countryCode: "IN", contentScope: "GLOBAL" }, "PK")).toBe(1);
  });
});
