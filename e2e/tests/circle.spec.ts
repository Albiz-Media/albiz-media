import { test, expect } from "../fixtures";

// Requires a captured CIRCLE session first:
//   TEST_USER_ROLE=CIRCLE TEST_USER_PASSWORD=<pick one> pnpm db:seed:test-user
//   node e2e/auth/capture-session.mjs CIRCLE
// then: E2E_ROLE=CIRCLE npx playwright test e2e/tests/circle.spec.ts
test.describe("Signed-in CIRCLE user", () => {
  test("feed loads, session is authenticated", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Sign in", exact: true })).toHaveCount(0);
  });

  test("circle page loads without runtime errors", async ({ page }) => {
    await page.goto("/circle");
    await expect(page.locator("body")).toBeVisible();
  });
});
