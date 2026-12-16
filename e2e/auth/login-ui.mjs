// Usage: node e2e/auth/login-ui.mjs <role-name> <email> <password>
//
// For roles with known, already-seeded dev credentials (ADMIN via
// prisma/seed.ts, NORMAL via prisma/seed-test-user.mjs) this drives the
// app's real sign-in UI — the same form a human uses — rather than hitting
// NextAuth's API directly, then saves the resulting session to
// e2e/.auth/<role-name>.json for reuse via E2E_ROLE=<role-name>.
//
// Roles without a safe seeded account (CIRCLE/AUTHOR/EDITOR/UPLOADER) should
// use capture-session.mjs instead, which waits for a human to sign in.
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const [role, email, password] = process.argv.slice(2);
if (!role || !email || !password) {
  console.error("Usage: node e2e/auth/login-ui.mjs <role-name> <email> <password>");
  process.exit(1);
}

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const outDir = path.join(process.cwd(), "e2e", ".auth");
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, `${role}.json`);

const browser = await chromium.launch(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {});
const context = await browser.newContext();
const page = await context.newPage();

async function signInOnWebsite() {
  await page.goto(baseURL);
  await page.getByRole("button", { name: "Sign in", exact: true }).first().click();
  await page.getByPlaceholder("you@example.com").fill(email);
  await page.getByPlaceholder("Enter your password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
}

const isAdmin = role.toLowerCase() === "admin";
if (isAdmin) {
  await page.goto(`${baseURL}/admin`);
  await page.getByPlaceholder("you@example.com").fill(email);
  await page.getByPlaceholder("Enter your password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
} else {
  await signInOnWebsite();
}

// Confirm via the session endpoint rather than guessing at UI state. The admin has its own
// sign-in and cookie (it no longer uses the website's session), so it has its own endpoint.
let authed = false;
for (let i = 0; i < 15; i++) {
  const res = await page.request.get(`${baseURL}${isAdmin ? "/api/admin/auth/session" : "/api/auth/session"}`);
  const body = await res.json().catch(() => null);
  if (isAdmin ? body?.state === "signed-in" : body?.user) {
    authed = true;
    break;
  }
  await new Promise((r) => setTimeout(r, 1000));
}

if (!authed) {
  console.error(`Could not confirm sign-in for ${role}. Check credentials or UI selectors (the login form may have changed).`);
  await browser.close();
  process.exit(1);
}

// The admin's own cookie only opens /api/admin. Many tests also call website routes as the admin,
// so the saved session carries the website sign-in too (a different cookie, same account).
if (isAdmin) {
  await signInOnWebsite();
  let websiteOk = false;
  for (let i = 0; i < 15 && !websiteOk; i++) {
    const body = await (await page.request.get(`${baseURL}/api/auth/session`)).json().catch(() => null);
    websiteOk = !!body?.user;
    if (!websiteOk) await new Promise((r) => setTimeout(r, 1000));
  }
  if (!websiteOk) {
    console.error("Admin signed in, but the website sign-in for the same account did not complete.");
    await browser.close();
    process.exit(1);
  }
}

await context.storageState({ path: outFile });
console.log(`Signed in as ${role} — saved session to ${outFile}`);
await browser.close();
