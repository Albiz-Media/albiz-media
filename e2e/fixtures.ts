import { test as base, expect } from "@playwright/test";

// Auto-attached to every test via `page`. Fails the test if the page throws
// an uncaught runtime error or the server returns a 5xx — this is exactly
// the class of bug that type-checking misses (e.g. the Server/Client
// Component boundary crash from the admin dashboard redesign, which only
// ever showed up at render time).
export const test = base.extend<{ forEachTest: void }>({
  forEachTest: [
    async ({ page }, use) => {
      const pageErrors: string[] = [];
      const serverErrors: string[] = [];

      page.on("pageerror", (err) => pageErrors.push(err.message));
      page.on("response", (res) => {
        if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.request().method()} ${res.url()}`);
      });

      await use();

      expect(pageErrors, "uncaught runtime error(s) in the browser").toEqual([]);
      expect(serverErrors, "server error response(s) (5xx)").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
