import { test, expect } from "../fixtures";
import { authedRequest, anonRequest, currentUserId } from "../helpers";

// docs/qa-test-cases.md section 10, "Settings & Profile" — SET-00x.
//
// Scoped deliberately: SET-005 (change password), SET-006 (2FA toggle), and
// SET-008 (deactivate account) all mutate account/session state in a way
// getAuthUser() treats as immediately session-invalidating (sessionVersion
// bump) or hard to safely reverse — running them against the shared captured
// storageState sessions in e2e/.auth/ would permanently break those files for
// every other suite, with no disposable account available to use instead
// (signup requires email verification; see prior session notes on this same
// blocker for CIR-006). Not written here. SET-001/002/003(crop)/009/010/011
// are UI-only or localStorage-only, not server behavior — not written here
// either, consistent with this suite's API-level-only approach throughout.
// SET-004 isn't written at all: there is no handle-change endpoint in the
// codebase (see docs/qa-test-cases.md finding #12) — nothing to call.

test.describe("Settings & Profile — SET-00x", () => {
  test("AUTH-048 regression guard: GET /api/settings requires auth and never reads a userId param", async () => {
    const anon = await anonRequest();
    const res = await anon.get("/api/settings?userId=1");
    expect(res.status()).toBe(401);
    await anon.dispose();
  });

  test("SET-007 (known gap, expected to fail) GET /api/block should require auth, currently leaks any user's block list", async () => {
    const circle = await authedRequest("CIRCLE");
    const admin = await authedRequest("ADMIN");
    const circleId = await currentUserId(circle);
    const adminId = await currentUserId(admin);

    const block = await circle.post("/api/block", { data: { blockedId: adminId } });
    expect(block.ok()).toBeTruthy();

    try {
      // This asserts the documented, correct behavior (401) — a failure
      // means the real unauthenticated IDOR (docs/qa-test-cases.md finding
      // #11) is confirmed live, not a test bug.
      const anon = await anonRequest();
      const leak = await anon.get(`/api/block?userId=${circleId}`);
      expect(leak.status()).toBe(401);
      await anon.dispose();

      // Positive path: the owner can read their own list via the same
      // (unauthenticated-capable) endpoint.
      const ownList = await circle.get(`/api/block?userId=${circleId}`);
      const ownBody = await ownList.json();
      expect(ownBody.some((b: any) => b.blockedId === adminId)).toBe(true);
    } finally {
      await circle.delete("/api/block", { data: { blockedId: adminId } }).catch(() => {});
    }

    await circle.dispose();
    await admin.dispose();
  });

  test("SET-003 profile fields (title/bio/location/website) update and reject an invalid website URL", async () => {
    const normal = await authedRequest("NORMAL");

    const update = await normal.patch("/api/user/profile", {
      data: { title: "E2E Test Title", bio: "E2E bio", location: "Dubai", website: "example.com" },
    });
    expect(update.ok()).toBeTruthy();

    const badUrl = await normal.patch("/api/user/profile", { data: { website: "not a valid url" } });
    expect(badUrl.status()).toBe(400);

    // Restore to a clean state for other suites.
    await normal.patch("/api/user/profile", { data: { title: "Test Account", bio: "", location: "", website: "" } });

    await normal.dispose();
  });
});
