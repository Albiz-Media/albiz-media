import { describe, expect, it } from "vitest";
import { RESERVED_HANDLES } from "./profile-edit";
import { appleComponents, buildAppleAppSiteAssociation, buildAssetLinks } from "./app-links";

const FP = "14:6D:E9:83:C5:73:06:50:D8:EE:B9:95:2F:34:FC:64:16:A0:83:42:E6:1D:BE:A8:8A:04:96:B2:3F:CF:44:E5";

describe("apple-app-site-association", () => {
  it("is valid and empty until the Team ID is set", () => {
    expect(buildAppleAppSiteAssociation({}, RESERVED_HANDLES)).toEqual({ applinks: { details: [] } });
    expect(buildAppleAppSiteAssociation({ teamId: "not-a-team" }, RESERVED_HANDLES).applinks.details).toEqual([]);
  });

  it("names the app by Team ID and bundle id", () => {
    const aasa = buildAppleAppSiteAssociation({ teamId: "ABCDE12345" }, RESERVED_HANDLES);
    expect(aasa.applinks.details).toHaveLength(1);
    expect((aasa.applinks.details[0] as { appIDs: string[] }).appIDs).toEqual(["ABCDE12345.com.albizmedia.app"]);
  });

  it("opens the story, tag and bell pages first, then keeps reserved words in the browser", () => {
    const components = appleComponents(RESERVED_HANDLES);
    const paths = components.map((c) => c["/"]);
    expect(paths.slice(0, 4)).toEqual(["/article/*", "/posts/*", "/hashtag/*", "/notifications"]);
    // The handle rule is last, so every exclusion above it wins.
    expect(paths.at(-1)).toBe("/?*");
    for (const word of ["admin", "settings", "messages", "explore", "shorts", "api"]) {
      expect(components).toContainEqual({ "/": `/${word}`, exclude: true });
      expect(components).toContainEqual({ "/": `/${word}/*`, exclude: true });
    }
  });

  it("never excludes a page it opens", () => {
    const components = appleComponents(RESERVED_HANDLES);
    for (const word of ["article", "posts", "hashtag", "notifications"]) {
      expect(components.some((c) => c.exclude && c["/"] === `/${word}`)).toBe(false);
    }
  });
});

describe("assetlinks.json", () => {
  it("is an empty list until a fingerprint is set", () => {
    expect(buildAssetLinks({})).toEqual([]);
    expect(buildAssetLinks({ androidFingerprints: "oops, not-a-fingerprint" })).toEqual([]);
  });

  it("lists every valid fingerprint for the package", () => {
    const links = buildAssetLinks({ androidFingerprints: ` ${FP.toLowerCase()} , nope,${FP.replace("14:", "15:")}` }) as {
      target: { package_name: string; sha256_cert_fingerprints: string[] };
    }[];
    expect(links).toHaveLength(1);
    expect(links[0].target.package_name).toBe("com.albizmedia.app");
    expect(links[0].target.sha256_cert_fingerprints).toEqual([FP, FP.replace("14:", "15:")]);
  });
});
