import { test, expect } from "../fixtures";
import { authedRequest } from "../helpers";

// docs/qa-test-cases.md section 11, "Media Upload & Content Workflow" — MED-00x.
// All three use the generic POST /api/upload route (app/api/upload/route.ts),
// which every upload surface in the app shares. MED-004 (upload progress UI)
// and MED-005 (drag-and-drop) are UI-only per the doc's own Automation column
// — not written here.

test.describe("Media Upload — MED-00x", () => {
  test("MED-001 valid image upload succeeds", async () => {
    const normal = await authedRequest("NORMAL");
    // hasValidImageSignature (app/api/upload/route.ts) only checks the first
    // 4 bytes against the PNG magic number — a minimal buffer with that
    // header is enough to pass, no real image encoding needed.
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.from("e2e fake png body")]);

    const res = await normal.post("/api/upload", {
      multipart: {
        category: "posts",
        file: { name: "e2e-test.png", mimeType: "image/png", buffer: png },
      },
    });
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.url).toBeTruthy();

    await normal.dispose();
  });

  test("MED-002 oversized file is rejected", async () => {
    const normal = await authedRequest("NORMAL");
    // MAX_UPLOAD_SIZE is 30MB (lib/blob-storage.ts, confirmed via
    // AZURE_MAX_FILE_SIZE=31457280 in .env) — the size check runs before the
    // signature check, so the buffer's actual bytes don't matter here.
    const oversized = Buffer.alloc(31 * 1024 * 1024, 0);

    const res = await normal.post("/api/upload", {
      multipart: {
        category: "posts",
        file: { name: "e2e-huge.png", mimeType: "image/png", buffer: oversized },
      },
    });
    expect(res.status()).toBe(400);
    expect((await res.json()).error).toMatch(/maximum allowed size/i);

    await normal.dispose();
  });

  test("MED-003 unsupported file type is rejected", async () => {
    const normal = await authedRequest("NORMAL");
    // .bmp is not in ALLOWED_IMAGE_MIME_TYPES/EXTENSIONS — rejected on the
    // format allowlist check, before any content-signature check runs.
    const res = await normal.post("/api/upload", {
      multipart: {
        category: "avatar",
        file: { name: "e2e-test.bmp", mimeType: "image/bmp", buffer: Buffer.from("not a real bmp, just test bytes") },
      },
    });
    expect(res.status()).toBe(400);
    expect((await res.json()).error).toMatch(/unsupported file type/i);

    await normal.dispose();
  });
});
