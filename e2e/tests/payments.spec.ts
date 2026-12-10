import { test, expect } from "../fixtures";
import { anonRequest } from "../helpers";

// docs/qa-test-cases.md section 14, "Payments / Stripe" — PAY-00x.
//
// STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET are both present-as-keys but
// empty-valued in this environment's .env (confirmed directly, without
// printing the values). app/api/stripe/webhook/route.ts checks for a missing
// stripe-signature header (400) BEFORE checking whether those env vars are
// configured (500) — so only the missing-header case is genuinely testable
// here. A real signature-tampering test, and PAY-001/003/004 (successful
// payment, idempotency, failed payment), all need a real webhook secret to
// construct a validly-signed event and cannot be verified live in this
// environment — same category of environment limitation as the Circle-upgrade
// Azure dependency (see docs/qa-test-cases.md finding #9).

test.describe("Payments / Stripe — PAY-00x", () => {
  test("PAY-002 webhook request with no stripe-signature header is rejected", async () => {
    const anon = await anonRequest();
    const res = await anon.post("/api/stripe/webhook", { data: { type: "test.event" } });
    expect(res.status()).toBe(400);
    expect((await res.json()).error).toMatch(/missing stripe-signature header/i);
    await anon.dispose();
  });

  test("PAY-002 (env-limited) a signed-looking request still fails — confirms the empty webhook secret, not a signature bug", async () => {
    const anon = await anonRequest();
    const res = await anon.post("/api/stripe/webhook", {
      headers: { "stripe-signature": "t=0,v1=notarealsignature" },
      data: { type: "test.event" },
    });
    // With a real secret this would be 400 (signature verification failed).
    // Here it's 500 because STRIPE_WEBHOOK_SECRET/STRIPE_SECRET_KEY are empty
    // in this environment — expected given that, not a live app defect.
    expect(res.status()).toBe(500);
    expect((await res.json()).error).toMatch(/webhook not configured/i);
    await anon.dispose();
  });
});
