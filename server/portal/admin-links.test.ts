import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * On its own address the admin container serves only /admin, so a plain `href="/some-page"` or
 * `router.push("/some-page")` in an admin screen would be a 404 there. Links to the website go
 * through `websiteUrl` (useAdminSession); links inside the admin start with /admin.
 */
const ROOT = path.resolve(__dirname, "../../app/admin");

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [path.join(dir, e.name)] : [],
  );
}

// href="/x", href={"/x"}, href={`/x...`}, and router.push / replace / location.href = "/x" where x is not admin
const PLAIN_PATH = /(href=\{?\s*["'`]|router\.(?:push|replace)\(\s*["'`]|location\.href\s*=\s*["'`])\/(?!admin\b|\/)[^"'`]*/g;

describe("admin screens only link to the admin, or to the website through websiteUrl", () => {
  for (const file of files(ROOT)) {
    it(path.relative(ROOT, file), () => {
      const bad = [...fs.readFileSync(file, "utf8").matchAll(PLAIN_PATH)]
        .map((m) => m[0])
        // The one allowed case: the native phone app's web view is sent from /admin to the website
        // home. That app only ever loads the website host, where "/" exists.
        .filter((hit) => !(path.basename(file) === "layout.tsx" && /^router\.replace\(\s*['"`]\/$/.test(hit)));
      expect(bad).toEqual([]);
    });
  }
});
