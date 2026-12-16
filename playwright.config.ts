import { defineConfig, devices } from "@playwright/test";

// Set E2E_ROLE to reuse a captured session (see e2e/auth/capture-session.mjs),
// e.g. `E2E_ROLE=ADMIN npx playwright test e2e/tests/admin`. Leave unset to
// run anonymous/public-only tests.
const role = process.env.E2E_ROLE;

export default defineConfig({
  testDir: "./e2e/tests",
  timeout: 30_000,
  // Running against `next dev`, not a production build: Turbopack compiles
  // each route on first hit, and parallel workers hitting the same
  // uncompiled route at once queue behind that single compile and blow past
  // the navigation timeout — seen firsthand (4 of 5 admin tests timed out in
  // parallel, then passed once run serially). Correctness over speed here.
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    ...(role ? { storageState: `e2e/.auth/${role}.json` } : {}),
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        // Optional: reuse a Chromium that is already installed (PW_CHROMIUM_PATH=/path/to/chrome).
        ...(process.env.PW_CHROMIUM_PATH ? { launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH } } : {}),
      },
    },
  ],
});
