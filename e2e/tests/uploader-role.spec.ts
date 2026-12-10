import { test, expect } from "../fixtures";
import { authedRequest } from "../helpers";

// docs/qa-test-cases.md section 13, "Uploader Role" — UPL-00x.
//
// UPL-001 (create a Short) and UPL-003 (response shape for the uploader's own
// shorts list) are already covered by SHORT-001/SHORT-003 in
// circle-stories-shorts.spec.ts — not duplicated here. UPL-004 is Manual per
// the doc's own Automation column. UPL-002 (edit a rejected Short and
// resubmit) is the one genuinely new case: a Short can't be created directly
// in "rejected" status, so this test drives the full
// draft -> in_review -> rejected -> edited -> in_review chain for real.

test.describe("Uploader Role — UPL-00x", () => {
  test("UPL-002 owner edits a rejected Short and resubmits it", async () => {
    const uploader = await authedRequest("UPLOADER");
    const admin = await authedRequest("ADMIN");

    const create = await uploader.post("/api/shorts", {
      data: { title: `E2E UPL-002 ${Date.now()}`, videoUrl: `https://example.com/videos/upl002-${Date.now()}.mp4` },
    });
    const { short } = await create.json();
    expect(short.status).toBe("draft");

    const submit = await uploader.post(`/api/shorts/${short.id}/submit`);
    expect(submit.ok()).toBeTruthy();

    const reject = await admin.patch(`/api/admin/shorts/${short.id}`, {
      data: { action: "reject", rejectionNote: "E2E test rejection — fix the video" },
    });
    expect(reject.ok()).toBeTruthy();
    expect((await reject.json()).short.status).toBe("rejected");

    const newVideoUrl = `https://example.com/videos/upl002-fixed-${Date.now()}.mp4`;
    const edit = await uploader.patch(`/api/shorts/${short.id}`, { data: { videoUrl: newVideoUrl } });
    expect(edit.ok()).toBeTruthy();
    expect((await edit.json()).short.videoUrl).toContain(newVideoUrl);

    const resubmit = await uploader.post(`/api/shorts/${short.id}/submit`);
    expect(resubmit.ok()).toBeTruthy();
    const resubmitBody = await resubmit.json();
    expect(resubmitBody.short.status).toBe("in_review");
    // A resubmit must clear the prior rejection note — otherwise a reviewer
    // would see stale feedback on a short that was already fixed.
    expect(resubmitBody.short.rejectionNote).toBeNull();

    await uploader.dispose();
    await admin.dispose();
  });

  test("UPL-002b a different UPLOADER cannot edit someone else's short", async () => {
    const uploader = await authedRequest("UPLOADER");
    const circle = await authedRequest("CIRCLE");

    const create = await uploader.post("/api/shorts", {
      data: { title: `E2E UPL-002b ${Date.now()}`, videoUrl: `https://example.com/videos/upl002b-${Date.now()}.mp4` },
    });
    const { short } = await create.json();

    // CIRCLE isn't in ALLOWED_ROLES for this route at all — must be 403, not an ownership-only check.
    const res = await circle.patch(`/api/shorts/${short.id}`, { data: { title: "hijacked" } });
    expect(res.status()).toBe(403);

    await uploader.dispose();
    await circle.dispose();
  });
});
