import { test, expect } from "../fixtures";

// Requires a captured NORMAL session first. The test user itself is created
// by the repo's own guarded local-only seed script (refuses to run against
// a non-local DB or in production):
//   TEST_USER_PASSWORD=<pick one> pnpm db:seed:test-user
//   node e2e/auth/login-ui.mjs NORMAL normal-test@albizmedia.test <that password>
// then: E2E_ROLE=NORMAL npx playwright test e2e/tests/normal.spec.ts
test.describe("Signed-in NORMAL user", () => {
  test("feed loads without runtime errors, session is authenticated", async ({ page }) => {
    await page.goto("/");
    // Confirms storageState reuse actually worked — an anonymous visitor
    // would still see this button.
    await expect(page.getByRole("button", { name: "Sign in", exact: true })).toHaveCount(0);
  });
});
