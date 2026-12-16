import { test, expect } from "../fixtures";
import { authedRequest, anonRequest, currentUserId } from "../helpers";

// docs/qa-test-cases.md section 12, "Admin Panel" — ADM-00x.
//
// Named admin-panel.spec.ts (not admin.spec.ts) deliberately: e2e/tests/admin.spec.ts
// already exists from earlier in this session and covers unrelated UI/dashboard
// smoke tests (page rendering via Playwright's `page` fixture). This file is
// API-level only, consistent with every other suite added this session.
//
// Scoped deliberately, same shared-session-preservation policy as elsewhere
// this session: ADM-001 (ban/unban) and ADM-003/004 (self-ban gap / role
// promotion) all mutate role/ban state on the shared captured ADMIN/CIRCLE/etc.
// sessions in e2e/.auth/ in a way that's hard to safely reverse (ban
// invalidates all of that user's sessions immediately — see
// invalidateUserSessions in app/api/admin/users/route.ts) — not written here.
// ADM-006/007/009/010/011/014 are UI-only or Manual per the doc's own
// Automation column. ADM-005 only exercises the reject path (never approve,
// which permanently flips user.verified with no unverify-via-this-route-pair
// path tested elsewhere). ADM-008 only exercises duplicate/cancel, never the
// send/test sub-routes, which could trigger a real email.

const ADMIN_GET_ROUTES = ["/api/admin/users", "/api/admin/verification-requests", "/api/admin/campaigns"];

test.describe("Admin Panel — ADM-00x", () => {
  test("ADM-012 unauthenticated requests to admin routes are rejected (401)", async () => {
    const anon = await anonRequest();
    for (const route of ADMIN_GET_ROUTES) {
      const res = await anon.get(route);
      expect(res.status(), `${route} should 401 with no session`).toBe(401);
    }
    await anon.dispose();
  });

  test("ADM-013 non-admin roles are rejected (401: the admin API only knows the admin's own cookie)", async () => {
    const normal = await authedRequest("NORMAL");
    for (const route of ADMIN_GET_ROUTES) {
      const res = await normal.get(route);
      expect(res.status(), `${route} should 401 for a NORMAL caller`).toBe(401);
    }
    await normal.dispose();
  });

  test("ADM-002 admin cannot delete their own account", async () => {
    const admin = await authedRequest("ADMIN");
    const adminId = await currentUserId(admin);

    const res = await admin.delete(`/api/admin/users?id=${adminId}`);
    expect(res.status()).toBe(400);
    expect((await res.json()).error).toBe("Cannot delete yourself");

    await admin.dispose();
  });

  test("ADM-005 verification request: submit then admin rejects it (approve path not exercised)", async () => {
    const normal = await authedRequest("NORMAL");
    const admin = await authedRequest("ADMIN");

    let requestId: number;
    const submit = await normal.post("/api/verification-request", { data: { reason: "E2E test submission" } });
    if (submit.status() === 409) {
      // A pending request already exists from a prior run of this suite —
      // reuse it rather than fail; the reject path is what's under test.
      const latest = await normal.get("/api/verification-request");
      requestId = (await latest.json()).request.id;
    } else {
      expect(submit.ok()).toBeTruthy();
      requestId = (await submit.json()).id;
    }

    const asNonAdmin = await normal.patch("/api/admin/verification-requests", {
      data: { id: requestId, action: "reject", note: "should be forbidden" },
    });
    expect(asNonAdmin.status()).toBe(401);

    const reject = await admin.patch("/api/admin/verification-requests", {
      data: { id: requestId, action: "reject", note: "E2E test rejection" },
    });
    expect(reject.ok()).toBeTruthy();

    // Already-processed request: a second action on it must be rejected (400), not silently re-applied.
    const rejectAgain = await admin.patch("/api/admin/verification-requests", {
      data: { id: requestId, action: "reject" },
    });
    expect(rejectAgain.status()).toBe(400);

    await normal.dispose();
    await admin.dispose();
  });

  test("ADM-008 campaign duplicate + cancel lifecycle", async () => {
    const admin = await authedRequest("ADMIN");

    const create = await admin.post("/api/admin/campaigns", {
      data: {
        name: `E2E Campaign ${Date.now()}`,
        subject: "E2E subject",
        bodyHtml: "<p>E2E test body</p>",
        audienceType: "admin",
      },
    });
    expect(create.status()).toBe(201);
    const { campaign: originalCampaign } = await create.json();

    const duplicate = await admin.post(`/api/admin/campaigns/${originalCampaign.id}/duplicate`);
    expect(duplicate.status()).toBe(201);
    const { campaign: dup } = await duplicate.json();
    expect(dup.name).toContain("(copy)");

    const edit = await admin.patch(`/api/admin/campaigns/${dup.id}`, { data: { subject: "Edited E2E subject" } });
    expect(edit.ok()).toBeTruthy();

    const cancel = await admin.post(`/api/admin/campaigns/${dup.id}/cancel`);
    expect(cancel.ok()).toBeTruthy();

    // Once cancelled, the atomic draft/sending-only guards on edit and cancel must both reject further changes (409).
    const editAfterCancel = await admin.patch(`/api/admin/campaigns/${dup.id}`, { data: { subject: "nope" } });
    expect(editAfterCancel.status()).toBe(409);

    const cancelAgain = await admin.post(`/api/admin/campaigns/${dup.id}/cancel`);
    expect(cancelAgain.status()).toBe(409);

    // Cleanup: the original is still a harmless draft — delete it. The
    // duplicate is now 'cancelled' (DELETE is draft-only, would 409) — left
    // in place, same as a real admin would see it stay in campaign history.
    await admin.delete(`/api/admin/campaigns/${originalCampaign.id}`);

    await admin.dispose();
  });
});
