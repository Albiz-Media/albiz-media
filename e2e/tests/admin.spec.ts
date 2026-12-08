import { test, expect } from "../fixtures";

// Requires a captured ADMIN session first — run:
//   node e2e/auth/login-ui.mjs ADMIN <seeded admin email> <seeded admin password>
// (see the ADMIN user in prisma/seed.ts for those credentials)
// then: E2E_ROLE=ADMIN npx playwright test e2e/tests/admin.spec.ts
//
// /admin has no Dashboard page of its own anymore — it redirects straight to
// /admin/analytics (its Overview tab), which is now the admin section's
// landing page. This suite is what would have caught the Server/Client
// Component boundary crash from the admin redesign automatically — that
// error only ever surfaced at render time, never in type-checking.
test.describe("Admin landing page (redirects to Analytics)", () => {
  test("/admin redirects to /admin/analytics and loads without runtime errors", async ({ page }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/analytics$/);
    await expect(page.getByRole("button", { name: "Overview" })).toBeVisible();
  });

  test("overview stat cards render", async ({ page }) => {
    await page.goto("/admin");
    // Unlike the old Dashboard (server-rendered with Prisma data baked in),
    // Analytics' stat cards fetch client-side (useTab(api.getAdminOverview))
    // and show a skeleton first — give the real data time to arrive.
    await expect(page.getByText("Total users")).toBeVisible({ timeout: 10000 });
    await expect(page.getByText("Impressions").first()).toBeVisible();
    await expect(page.getByText("Engagement rate").first()).toBeVisible();
  });

  test("chart range toggle switches window without crashing", async ({ page }) => {
    await page.goto("/admin");
    await page.getByRole("button", { name: "7D" }).click();
    await page.getByRole("button", { name: "90D" }).click();
    await page.getByRole("button", { name: "30D" }).click();
  });

  test("sidebar account card opens sign-out menu", async ({ page }) => {
    await page.goto("/admin");
    await page.getByText("Platform Administrator").click();
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  });
});
