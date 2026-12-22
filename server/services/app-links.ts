/**
 * The two small files phones read to learn which website addresses may open the Albiz app:
 *   /.well-known/apple-app-site-association   (iPhone, "universal links")
 *   /.well-known/assetlinks.json              (Android, "app links")
 *
 * The addresses are the website's own pages, so a shared link needs no new format:
 *   /article/{id}   /posts/{id}   /hashtag/{tag}   /notifications   /{handle}
 * Everything else (admin, settings, messages, Shorts...) stays in the browser. A one-segment
 * path that is not a page of the website is a profile handle, so the reserved words (the same
 * list the profile editor uses) are excluded by name. The app keeps the same rules in
 * `lib/core/links/app_link.dart`: change one, change the other.
 *
 * Who may open the app is set by deployment, not code: the Apple Team ID and the Android signing
 * fingerprints do not exist until the apps are created in App Store Connect and Play Console.
 * Until they are set, both files are valid and empty, so no phone verifies anything.
 */

export const DEFAULT_IOS_BUNDLE_ID = "com.albizmedia.app";
export const DEFAULT_ANDROID_PACKAGE = "com.albizmedia.app";

/** Pages with their own address that open in the app. These come before the handle rule. */
const OPEN_PATHS = ["/article/*", "/posts/*", "/hashtag/*", "/notifications"];
/** Reserved words that are web pages (or are held back) and have their own rule above. */
const HANDLED_ABOVE = new Set(["article", "posts", "hashtag", "notifications"]);

export type AppLinkEnv = {
  /** Apple Team ID, 10 characters. */
  teamId?: string;
  bundleId?: string;
  androidPackage?: string;
  /** SHA-256 certificate fingerprints, comma separated (the upload key and Play's app-signing key). */
  androidFingerprints?: string;
};

export function readAppLinkEnv(env: NodeJS.ProcessEnv = process.env): AppLinkEnv {
  return {
    teamId: env.APPLE_TEAM_ID?.trim() || undefined,
    bundleId: env.NEXT_PUBLIC_APPLE_BUNDLE_ID?.trim() || undefined,
    androidPackage: env.ANDROID_APP_PACKAGE?.trim() || undefined,
    androidFingerprints: env.ANDROID_CERT_SHA256?.trim() || undefined,
  };
}

type Component = { "/": string; exclude?: true };

/** The AASA rules, first match wins: the open pages, then the reserved words out, then any handle. */
export function appleComponents(reserved: Iterable<string>): Component[] {
  const components: Component[] = OPEN_PATHS.map((path) => ({ "/": path }));
  for (const word of [...reserved].sort()) {
    if (HANDLED_ABOVE.has(word)) continue;
    components.push({ "/": `/${word}`, exclude: true }, { "/": `/${word}/*`, exclude: true });
  }
  components.push({ "/": "/?*" });
  return components;
}

export function buildAppleAppSiteAssociation(env: AppLinkEnv, reserved: Iterable<string>) {
  const teamId = env.teamId;
  if (!teamId || !/^[A-Z0-9]{10}$/.test(teamId)) return { applinks: { details: [] as unknown[] } };
  return {
    applinks: {
      details: [{ appIDs: [`${teamId}.${env.bundleId ?? DEFAULT_IOS_BUNDLE_ID}`], components: appleComponents(reserved) }],
    },
  };
}

const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

export function buildAssetLinks(env: AppLinkEnv) {
  const fingerprints = (env.androidFingerprints ?? "")
    .split(",")
    .map((f) => f.trim().toUpperCase())
    .filter((f) => FINGERPRINT.test(f));
  if (fingerprints.length === 0) return [] as unknown[];
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: { namespace: "android_app", package_name: env.androidPackage ?? DEFAULT_ANDROID_PACKAGE, sha256_cert_fingerprints: fingerprints },
    },
  ];
}
