import { test, expect } from "../fixtures";
import { authedRequest, anonRequest } from "../helpers";

// docs/qa-test-cases.md ART-00x. Requires e2e/.auth/NORMAL.json,
// AUTHOR.json, and ADMIN.json.

test.describe("Articles — ART-00x", () => {
  test("ART-001 (known gap, expected to fail) NORMAL should not be able to create an Article draft", async () => {
    const normal = await authedRequest("NORMAL");
    const res = await normal.post("/api/posts", {
      data: { type: "ARTICLE", title: `E2E normal-article-attempt ${Date.now()}`, date: new Date().toISOString() },
    });
    // app/api/posts/route.ts's only role gate (CIRCLE/ADMIN) only fires for
    // type:"POST" — there is no equivalent check for type:"ARTICLE" as of
    // this commit, so a NORMAL user can currently create a draft here. This
    // test asserts the documented, correct behavior (403); a failure means
    // this permission bypass is confirmed live, not a test bug.
    expect(res.status()).toBe(403);
    await normal.dispose();
  });

  test("ART-002 AUTHOR can create an Article draft", async () => {
    const author = await authedRequest("AUTHOR");
    const res = await author.post("/api/posts", {
      data: { type: "ARTICLE", title: `E2E author draft ${Date.now()}`, articleParagraphs: ["First paragraph."], date: new Date().toISOString() },
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.id).toBeTruthy();
    await author.dispose();
  });

  test("ART-003 AI suggest-titles returns a clean array, not raw fenced JSON", async () => {
    const author = await authedRequest("AUTHOR");
    const res = await author.post("/api/author/ai", {
      data: { action: "suggest-titles", content: "A short article about renewable energy adoption in the UAE." },
    });
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(Array.isArray(body.result)).toBe(true);
    for (const title of body.result) {
      expect(typeof title).toBe("string");
      expect(title).not.toMatch(/```/);
    }
    await author.dispose();
  });

  test("ART-004 submit draft for review transitions draft -> submitted", async () => {
    const author = await authedRequest("AUTHOR");
    const create = await author.post("/api/posts", {
      data: { type: "ARTICLE", title: `E2E submit-for-review ${Date.now()}`, articleParagraphs: ["Body."], date: new Date().toISOString() },
    });
    const { id: postId } = await create.json();

    const submit = await author.put("/api/posts", { data: { postId, status: "submitted" } });
    expect(submit.ok()).toBeTruthy();

    await author.dispose();
  });

  test("ART-008 draft is invisible to anonymous and unrelated NORMAL users", async () => {
    const author = await authedRequest("AUTHOR");
    const normal = await authedRequest("NORMAL");
    const anon = await anonRequest();

    const create = await author.post("/api/posts", {
      data: { type: "ARTICLE", title: `E2E draft-protection ${Date.now()}`, articleParagraphs: ["Secret draft body."], date: new Date().toISOString() },
    });
    const { id: postId } = await create.json();

    const asAnon = await anon.get(`/article/${postId}`);
    expect(asAnon.status()).toBe(404);

    const asNormal = await normal.get(`/article/${postId}`);
    expect(asNormal.status()).toBe(404);

    const asAuthor = await author.get(`/article/${postId}`);
    expect(asAuthor.status()).toBe(200);

    await author.dispose();
    await normal.dispose();
    await anon.dispose();
  });

  test("ART-009 published article page renders OpenGraph metadata", async () => {
    const admin = await authedRequest("ADMIN");
    const create = await admin.post("/api/posts", {
      data: {
        type: "ARTICLE",
        title: `E2E published metadata check ${Date.now()}`,
        articleParagraphs: ["Published body for metadata assertions."],
        status: "published",
        date: new Date().toISOString(),
      },
    });
    expect(create.ok()).toBeTruthy();
    const { id: postId } = await create.json();

    const anon = await anonRequest();
    const page = await anon.get(`/article/${postId}`);
    expect(page.status()).toBe(200);
    const html = await page.text();
    expect(html).toMatch(/property="og:title"/);
    expect(html).toMatch(/rel="canonical"/);

    await admin.dispose();
    await anon.dispose();
  });
});
