import { describe, expect, it } from "vitest";
import { parseClientInfo } from "./client-info";

describe("parseClientInfo", () => {
  it("reads every part of the header", () => {
    expect(parseClientInfo("app=Albiz; v=1.2.0; build=12; platform=iOS; os=18.7; model=iPhone 15 Pro")).toEqual({
      app: "Albiz",
      version: "1.2.0",
      build: 12,
      platform: "ios",
      os: "18.7",
      model: "iPhone 15 Pro",
    });
  });

  it("drops values it cannot trust", () => {
    const info = parseClientInfo("build=1.5; platform=windows; v=2");
    expect(info).toMatchObject({ build: null, platform: null, version: "2" });
  });

  it("ignores a missing, empty or oversized header", () => {
    expect(parseClientInfo(null)).toBeNull();
    expect(parseClientInfo("nonsense")).toBeNull();
    expect(parseClientInfo(`model=${"x".repeat(600)}`)).toBeNull();
  });
});
