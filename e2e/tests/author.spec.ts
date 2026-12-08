import { test, expect } from "../fixtures";

// Requires a captured AUTHOR session first — run:
//   node e2e/auth/capture-session.mjs AUTHOR
// (sign in with the seeded demo author account shown on the admin sign-in
// screen) then: E2E_ROLE=AUTHOR npx playwright test e2e/tests/author.spec.ts
test.describe("Author dashboard", () => {
  test("dashboard loads with author nav", async ({ page }) => {
    await page.goto("/authors");
    await expect(page.getByRole("link", { name: "Articles" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Drafts" })).toBeVisible();
  });
});
