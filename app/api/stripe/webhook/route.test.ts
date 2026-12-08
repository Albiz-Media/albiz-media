import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import { NextRequest } from "next/server";
import Stripe from "stripe";

const h = vi.hoisted(() => ({
  findEvent: vi.fn(),
  createEvent: vi.fn(),
  findCustomer: vi.fn(),
  upsertInvoice: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    stripeWebhookEvent: { findUnique: h.findEvent, create: h.createEvent },
    stripeCustomer: { findUnique: h.findCustomer },
    stripeInvoice: { upsert: h.upsertInvoice },
  },
}));

import { POST } from "./route";

const SECRET = "whsec_test_only";
vi.stubEnv("STRIPE_WEBHOOK_SECRET", SECRET);
vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_not_real");
afterAll(() => vi.unstubAllEnvs());

/** A genuinely signed event; nothing is sent to Stripe. */
function deliver(secret = SECRET) {
  const payload = JSON.stringify({
    id: "evt_1",
    type: "invoice.payment_succeeded",
    data: { object: { id: "in_1", customer: "cus_1", status: "paid", amount_paid: 100, currency: "usd" } },
  });
  const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret });
  return POST(
    new NextRequest("https://app.test/api/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": signature },
      body: payload,
    }),
  );
}

/** A tiny stand-in for the table of handled events. */
let recorded: Set<string>;
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  recorded = new Set();
  h.findEvent.mockImplementation(async ({ where }) => (recorded.has(where.stripeEventId) ? { id: 1 } : null));
  h.createEvent.mockImplementation(async ({ data }) => void recorded.add(data.stripeEventId));
  h.findCustomer.mockResolvedValue({ userId: 5 });
  h.upsertInvoice.mockResolvedValue({});
});

describe("Stripe webhook", () => {
  it("processes an event once, however often it is sent", async () => {
    expect((await deliver()).status).toBe(200);
    expect((await deliver()).status).toBe(200);
    expect(h.upsertInvoice).toHaveBeenCalledTimes(1);
  });

  it("processes a failed event when Stripe sends it again", async () => {
    h.upsertInvoice.mockRejectedValueOnce(new Error("database hiccup"));
    expect((await deliver()).status).toBe(500);
    expect(recorded.size).toBe(0);
    expect((await deliver()).status).toBe(200);
    expect(h.upsertInvoice).toHaveBeenCalledTimes(2);
    expect(recorded.has("evt_1")).toBe(true);
  });

  it("asks for a retry when the handled list cannot be read or written", async () => {
    h.findEvent.mockRejectedValueOnce(new Error("down"));
    expect((await deliver()).status).toBe(500);
    expect(h.upsertInvoice).not.toHaveBeenCalled();
    h.createEvent.mockRejectedValueOnce(new Error("down"));
    expect((await deliver()).status).toBe(500);
  });

  it("accepts it when another copy recorded the event first", async () => {
    h.createEvent.mockRejectedValueOnce(Object.assign(new Error("duplicate"), { code: "P2002" }));
    expect((await deliver()).status).toBe(200);
  });

  it("still refuses a wrong signature", async () => {
    expect((await deliver("whsec_other")).status).toBe(400);
    expect(h.findEvent).not.toHaveBeenCalled();
  });
});
