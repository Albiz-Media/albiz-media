import { test, expect } from "../fixtures";
import { authedRequest, currentUserId } from "../helpers";

// docs/qa-test-cases.md section 6, "Circle, Stories & Shorts" — CIR-00x, SHORT-00x.
// Requires: e2e/.auth/{NORMAL,CIRCLE,ADMIN,UPLOADER}.json.
//
// CIR-003 (story viewer nav) and CIR-004 (24h expiry) are UI/manual per the QA
// doc itself (expiresAt is always server-computed as now+24h on create — there
// is no way to produce an already-expired story through the API). Not written
// here, consistent with that doc's own Automation column.

test.describe("Stories — CIR-00x", () => {
  test("CIR-001 NORMAL cannot create a Story", async () => {
    const normal = await authedRequest("NORMAL");
    const res = await normal.post("/api/stories", {
      data: { imageUrl: "https://example.com/story.jpg" },
    });
    expect(res.status()).toBe(403);
    await normal.dispose();
  });

  test("CIR-002 CIRCLE can create a Story", async () => {
    const circle = await authedRequest("CIRCLE");
    const res = await circle.post("/api/stories", {
      data: { imageUrl: `https://example.com/story-${Date.now()}.jpg` },
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.storyId).toBeTruthy();
    await circle.dispose();
  });

  test("CIR-008 circle-visibility story is hidden from NORMAL, visible to CIRCLE/ADMIN", async () => {
    // app/api/circle/feed is deliberately public to any visitor — not the
    // circle-exclusivity mechanism the QA doc's wording assumes. The real one
    // is Story.visibility === "circle", enforced server-side in GET /api/stories.
    const circle = await authedRequest("CIRCLE");
    const normal = await authedRequest("NORMAL");
    const admin = await authedRequest("ADMIN");
    const circleId = await currentUserId(circle);

    const create = await circle.post("/api/stories", {
      data: { imageUrl: `https://example.com/circle-story-${Date.now()}.jpg`, visibility: "circle" },
    });
    const { storyId } = await create.json();

    const asNormal = await normal.get(`/api/stories?userId=${circleId}`);
    const normalBody = await asNormal.json();
    const normalGroup = (normalBody.storyUsers ?? []).find((g: any) => g.user.id === circleId);
    expect((normalGroup?.stories ?? []).some((s: any) => s.id === storyId)).toBe(false);

    const asAdmin = await admin.get(`/api/stories?userId=${circleId}`);
    const adminBody = await asAdmin.json();
    const adminGroup = (adminBody.storyUsers ?? []).find((g: any) => g.user.id === circleId);
    expect((adminGroup?.stories ?? []).some((s: any) => s.id === storyId)).toBe(true);

    await circle.dispose();
    await normal.dispose();
    await admin.dispose();
  });
});

// Shared multipart body builder for /api/circle-upgrade. accountType
// "individual" skips the `company` requirement; country "AE" (non-India)
// skips the registration-number regex entirely (app/api/circle-upgrade/route.ts
// only validates format for India), so any non-empty value works.
function circleUpgradeForm(suffix: string | number) {
  return {
    fullName: "E2E Test Applicant",
    professionalTitle: "QA Engineer",
    accountType: "individual",
    city: "Dubai",
    country: "AE",
    reason: "E2E automated test submission",
    "registrationType[0]": "PASSPORT",
    "registrationNumber[0]": `X${suffix}`,
    "verificationDocuments[0][0]": {
      name: "id.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("e2e test document"),
    },
  };
}

// CIR-005/006/007 require an actual file upload to Azure Blob Storage —
// app/api/circle-upgrade/route.ts's saveUploadedFile() deliberately has no
// local-disk fallback (unlike app/api/upload/route.ts, which does), so these
// are only runnable in an environment with a real AZURE_STORAGE_CONNECTION_STRING.
// Confirmed directly (not assumed) by calling blobStorageService.uploadFile()
// in isolation: this dev env's AZURE_STORAGE_CONNECTION_STRING is present but
// empty, so isAvailable is false and the route always 500s before ever
// reaching the PENDING/approve/reject logic this section means to test.
test.describe("Circle upgrade — CIR-00x", () => {
  test("CIR-005 + CIR-007 NORMAL submits an upgrade request, ADMIN rejects it", async () => {
    test.skip(true, "Requires a real AZURE_STORAGE_CONNECTION_STRING in this environment — see comment above");
    const normal = await authedRequest("NORMAL");
    const admin = await authedRequest("ADMIN");

    const submit = await normal.post("/api/circle-upgrade", { multipart: circleUpgradeForm(Date.now()) });
    expect(submit.ok()).toBeTruthy();
    const submitBody = await submit.json();
    expect(submitBody.success).toBe(true);
    const requestId = submitBody.request.id;

    const reject = await admin.post(`/api/circle-upgrade/${requestId}/reject`, {
      data: { reason: "E2E test cleanup" },
    });
    expect(reject.ok()).toBeTruthy();

    await normal.dispose();
    await admin.dispose();
  });

  test("CIR-006 approve is ADMIN-only and only valid on a PENDING request", async () => {
    // Deliberately never calls approve to success here: approving mutates the
    // submitter's role to CIRCLE permanently (app/api/circle-upgrade/[id]/approve/route.ts).
    // The shared NORMAL test account is reused by feed.spec.ts/articles.spec.ts,
    // which assume it stays NORMAL — flipping it would silently break those
    // suites. Testing the real role-mutation path would need a disposable
    // account, which needs either a live sign-in (blocked — see session notes
    // on credential-based login) or a new seeded persona with email
    // verification bypassed (more setup than this slice warrants). Deferred,
    // consistent with how ART-005/006/007's full editor workflow was deferred
    // earlier. What's tested instead: both of approve's real guards.
    test.skip(true, "Requires a real AZURE_STORAGE_CONNECTION_STRING in this environment — see comment above");
    const normal = await authedRequest("NORMAL");
    const circle = await authedRequest("CIRCLE");
    const admin = await authedRequest("ADMIN");

    const submit = await normal.post("/api/circle-upgrade", { multipart: circleUpgradeForm(`${Date.now()}b`) });
    const { request } = await submit.json();

    const asNonAdmin = await circle.post(`/api/circle-upgrade/${request.id}/approve`);
    expect(asNonAdmin.status()).toBe(403);

    await admin.post(`/api/circle-upgrade/${request.id}/reject`);
    const approveAfterReject = await admin.post(`/api/circle-upgrade/${request.id}/approve`);
    expect(approveAfterReject.status()).toBe(400);

    await normal.dispose();
    await circle.dispose();
    await admin.dispose();
  });
});

test.describe("Shorts — SHORT-00x", () => {
  test("SHORT-001 UPLOADER creates a Short as a draft", async () => {
    const uploader = await authedRequest("UPLOADER");
    const res = await uploader.post("/api/shorts", {
      data: { title: `E2E short ${Date.now()}`, videoUrl: `https://example.com/videos/e2e-${Date.now()}.mp4` },
    });
    expect(res.status()).toBe(201);
    const { short } = await res.json();
    expect(short.id).toBeTruthy();
    expect(short.status).toBe("draft");
    await uploader.dispose();
  });

  test("SHORT-002 NORMAL cannot create a Short", async () => {
    const normal = await authedRequest("NORMAL");
    const res = await normal.post("/api/shorts", {
      data: { title: "nope", videoUrl: "https://example.com/videos/nope.mp4" },
    });
    expect(res.status()).toBe(403);
    await normal.dispose();
  });

  test("SHORT-003 full moderation chain: draft -> in_review -> approved -> published (not just approved)", async () => {
    const uploader = await authedRequest("UPLOADER");
    const admin = await authedRequest("ADMIN");

    const create = await uploader.post("/api/shorts", {
      data: { title: `E2E moderation ${Date.now()}`, videoUrl: `https://example.com/videos/mod-${Date.now()}.mp4` },
    });
    const { short } = await create.json();

    const submit = await uploader.post(`/api/shorts/${short.id}/submit`);
    expect(submit.ok()).toBeTruthy();
    expect((await submit.json()).short.status).toBe("in_review");

    // publish is only valid from "approved" — an in_review short must reject it.
    const publishTooEarly = await admin.patch(`/api/admin/shorts/${short.id}`, { data: { action: "publish" } });
    expect(publishTooEarly.status()).toBe(422);

    const approve = await admin.patch(`/api/admin/shorts/${short.id}`, { data: { action: "approve" } });
    expect(approve.ok()).toBeTruthy();
    expect((await approve.json()).short.status).toBe("approved");

    // Approved alone must not be treated as published (QA doc wording checked
    // against app/api/shorts/feed/route.ts, which filters strictly on
    // status === "published").
    const publish = await admin.patch(`/api/admin/shorts/${short.id}`, { data: { action: "publish" } });
    expect(publish.ok()).toBeTruthy();
    const publishedBody = await publish.json();
    expect(publishedBody.short.status).toBe("published");
    expect(publishedBody.short.publishedAt).toBeTruthy();

    await uploader.dispose();
    await admin.dispose();
  });

  test("SHORT-005 view count increments once per logged-in user, not per request", async () => {
    const uploader = await authedRequest("UPLOADER");
    const normal = await authedRequest("NORMAL");

    const create = await uploader.post("/api/shorts", {
      data: { title: `E2E view-dedup ${Date.now()}`, videoUrl: `https://example.com/videos/view-${Date.now()}.mp4` },
    });
    const { short } = await create.json();

    const firstView = await normal.post(`/api/shorts/${short.id}/watch`, { data: { action: "view" } });
    expect(firstView.ok()).toBeTruthy();
    expect((await firstView.json()).counted).toBe(true);

    const secondView = await normal.post(`/api/shorts/${short.id}/watch`, { data: { action: "view" } });
    expect(secondView.ok()).toBeTruthy();
    expect((await secondView.json()).counted).toBe(false);

    await uploader.dispose();
    await normal.dispose();
  });

  test("SHORT-006 video with a spoofed extension but invalid content is rejected", async () => {
    const uploader = await authedRequest("UPLOADER");
    // Real extension/mime allowlist passes (mp4), but the content-signature
    // check (app/api/upload/route.ts's hasValidVideoSignature) must still
    // reject non-video bytes — distinct from MSG-004's plain extension check.
    const res = await uploader.post("/api/upload", {
      multipart: {
        category: "videos",
        file: {
          name: "fake-video.mp4",
          mimeType: "video/mp4",
          buffer: Buffer.from("this is not a real video file, just test bytes"),
        },
      },
    });
    expect(res.status()).toBe(400);
    await uploader.dispose();
  });
});
