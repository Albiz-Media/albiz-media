import { test, expect } from "../fixtures";

// docs/qa-test-cases.md AUTH-001/002/003 — hits the signup API directly,
// matching the doc's own "Automatable" test method column. Anonymous, no
// captured session needed.
test.describe("Signup — AUTH-00x", () => {
  test("AUTH-001 successful signup creates an unverified user", async ({ request }) => {
    const email = `e2e-signup-${Date.now()}@example.com`;
    const res = await request.post("/api/auth/signup", {
      data: { name: "E2E Test User", email, password: "e2e-Signup-check-2026!" },
    });
    expect(res.status()).toBe(200);
    expect((await res.json()).success).toBe(true);
  });

  test("AUTH-002 password under 8 chars is rejected", async ({ request }) => {
    const email = `e2e-shortpw-${Date.now()}@example.com`;
    const res = await request.post("/api/auth/signup", {
      data: { name: "E2E Test User", email, password: "abc" },
    });
    expect(res.status()).toBe(400);
    expect((await res.json()).error).toMatch(/at least 8 characters/i);
  });

  test("AUTH-003 duplicate email is rejected", async ({ request }) => {
    const email = `e2e-dup-${Date.now()}@example.com`;
    const first = await request.post("/api/auth/signup", {
      data: { name: "E2E Test User", email, password: "e2e-Signup-check-2026!" },
    });
    expect(first.status()).toBe(200);

    const second = await request.post("/api/auth/signup", {
      data: { name: "E2E Test User", email, password: "e2e-Signup-check-2026!" },
    });
    expect(second.status()).toBe(409);
  });
});
