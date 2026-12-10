import { test, expect } from "../fixtures";

// Requires a captured UPLOADER session first:
//   TEST_USER_ROLE=UPLOADER TEST_USER_PASSWORD=<pick one> pnpm db:seed:test-user
//   node e2e/auth/capture-session.mjs UPLOADER
// then: E2E_ROLE=UPLOADER npx playwright test e2e/tests/uploader.spec.ts
test.describe("Uploader dashboard", () => {
  test("dashboard loads with uploader nav", async ({ page }) => {
    await page.goto("/uploader");
    await expect(page.getByRole("link", { name: "My Shorts" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Analytics" })).toBeVisible();
  });
});
