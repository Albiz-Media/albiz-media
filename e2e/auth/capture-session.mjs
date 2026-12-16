// Usage: node e2e/auth/capture-session.mjs <role-name>
//
// Opens a real, visible browser window against the running dev server.
// Sign in there yourself with whatever account you want this role's tests
// to run as — this script never sees or handles the password. It polls
// NextAuth's own session endpoint and, the moment it detects you're signed
// in, saves the authenticated session to e2e/.auth/<role-name>.json and
// closes the window. The test suite reuses that file via E2E_ROLE=<role-name>
// so it never needs real credentials again until the session expires.
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const role = process.argv[2];
if (!role) {
  console.error("Usage: node e2e/auth/capture-session.mjs <role-name>");
  process.exit(1);
}

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const startPath = role.toLowerCase() === "admin" ? "/admin" : "/";

const outDir = path.join(process.cwd(), "e2e", ".auth");
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, `${role}.json`);

const browser = await chromium.launch({ headless: false });
const context = await browser.newContext();
const page = await context.newPage();
await page.goto(`${baseURL}${startPath}`);

console.log(`\nBrowser window opened at ${baseURL}${startPath}.`);
console.log(`Sign in there as the "${role}" role — this will be detected automatically.\n`);

const deadline = Date.now() + 10 * 60 * 1000; // 10 minutes to sign in
let signedIn = false;
while (Date.now() < deadline) {
  // The admin has its own session (not the website's), so it has its own endpoint.
  const isAdmin = role.toLowerCase() === "admin";
  const res = await page.request.get(`${baseURL}${isAdmin ? "/api/admin/auth/session" : "/api/auth/session"}`);
  const body = await res.json().catch(() => null);
  if (isAdmin ? body?.state === "signed-in" : body?.user) {
    signedIn = true;
    break;
  }
  await new Promise((r) => setTimeout(r, 2000));
}

if (!signedIn) {
  console.error("Timed out waiting for sign-in (10 minutes). Nothing saved — run again when ready.");
  await browser.close();
  process.exit(1);
}

await context.storageState({ path: outFile });
console.log(`Signed in — saved session to ${outFile}`);
await browser.close();
