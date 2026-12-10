import { test, expect } from "../fixtures";

// Requires a captured EDITOR session first:
//   TEST_USER_ROLE=EDITOR TEST_USER_PASSWORD=<pick one> pnpm db:seed:test-user
//   node e2e/auth/capture-session.mjs EDITOR
// then: E2E_ROLE=EDITOR npx playwright test e2e/tests/editor.spec.ts
test.describe("Editor dashboard", () => {
  test("dashboard loads with editor nav", async ({ page }) => {
    await page.goto("/editor");
    await expect(page.getByRole("link", { name: "Queue" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Activity" })).toBeVisible();
  });
});
