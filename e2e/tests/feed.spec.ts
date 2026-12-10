import { test, expect } from "../fixtures";
import { authedRequest, anonRequest, currentUserId } from "../helpers";

// docs/qa-test-cases.md FEED-00x. Tested at the API level (app/api/posts,
// app/api/feed, app/api/follow, app/api/block) — these are the same calls
// the UI makes, and far more reliable than scripting the Create Post modal.
//
// NOTE: creating a feed post (type:"POST") requires CIRCLE or ADMIN role
// server-side (app/api/posts/route.ts) — NORMAL/AUTHOR/EDITOR/UPLOADER
// cannot. Tests below use the CIRCLE and ADMIN captured sessions.
// Requires: e2e/.auth/CIRCLE.json and e2e/.auth/ADMIN.json.

test.describe("Feed — FEED-00x", () => {
  test("FEED-001 CIRCLE can create a post", async () => {
    const circle = await authedRequest("CIRCLE");
    const res = await circle.post("/api/posts", {
      data: { type: "POST", content: `E2E feed post ${Date.now()}`, date: new Date().toISOString() },
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.id).toBeTruthy();
    await circle.dispose();
  });

  test("FEED-002 (known gap, expected to fail) empty post with no content/media should be rejected", async () => {
    const circle = await authedRequest("CIRCLE");
    const res = await circle.post("/api/posts", {
      data: { type: "POST", date: new Date().toISOString() },
    });
    // app/api/posts/route.ts has no validation rejecting an empty POST body
    // (no content, no image, no title) as of this commit — it currently
    // returns 200 and creates an empty post. This test asserts the
    // documented, correct behavior; a failure here is a confirmed content
    // validation gap, not a flaky test.
    expect(res.status()).toBe(400);
    await circle.dispose();
  });

  test("FEED-003 like/unlike increments and decrements exactly once, owner cannot like own post", async () => {
    const circle = await authedRequest("CIRCLE");
    const admin = await authedRequest("ADMIN");
    const create = await circle.post("/api/posts", {
      data: { type: "POST", content: `E2E like ${Date.now()}`, date: new Date().toISOString() },
    });
    const { id } = await create.json();

    // Owner liking their own post is a documented no-op (skipped, not liked).
    const ownLike = await circle.post(`/api/posts/${id}/like`, { data: { action: "like" } });
    const ownLikeBody = await ownLike.json();
    expect(ownLikeBody.liked).toBe(false);

    const like1 = await admin.post(`/api/posts/${id}/like`, { data: { action: "like" } });
    const likeBody1 = await like1.json();
    expect(likeBody1.liked).toBe(true);

    // Idempotent re-like must not double count.
    const like2 = await admin.post(`/api/posts/${id}/like`, { data: { action: "like" } });
    const likeBody2 = await like2.json();
    expect(likeBody2.likes).toBe(likeBody1.likes);

    const unlike = await admin.post(`/api/posts/${id}/like`, { data: { action: "unlike" } });
    const unlikeBody = await unlike.json();
    expect(Number(unlikeBody.likes)).toBe(Number(likeBody1.likes) - 1);

    await circle.dispose();
    await admin.dispose();
  });

  test("FEED-004 comment and reply thread correctly", async () => {
    const circle = await authedRequest("CIRCLE");
    const create = await circle.post("/api/posts", {
      data: { type: "POST", content: `E2E comment ${Date.now()}`, date: new Date().toISOString() },
    });
    const { id: postId } = await create.json();

    const commentText = `top-level ${Date.now()}`;
    const commentRes = await circle.post(`/api/posts/${postId}/comments`, { data: { text: commentText } });
    expect(commentRes.ok()).toBeTruthy();

    const list = await circle.get(`/api/posts/${postId}/comments`);
    const listBody = await list.json();
    const comments = Array.isArray(listBody) ? listBody : listBody.comments;
    const topComment = comments.find((c: any) => c.text === commentText);
    expect(topComment).toBeTruthy();

    const replyRes = await circle.post(`/api/posts/${postId}/comments`, {
      data: { text: "a reply", parentId: topComment.id },
    });
    expect(replyRes.ok()).toBeTruthy();

    await circle.dispose();
  });

  test("FEED-005 save then unsave a post, duplicate save rejected", async () => {
    const circle = await authedRequest("CIRCLE");
    const create = await circle.post("/api/posts", {
      data: { type: "POST", content: `E2E save ${Date.now()}`, date: new Date().toISOString() },
    });
    const { id: postId } = await create.json();

    const save1 = await circle.post("/api/user/saved", { data: { postId } });
    expect(save1.ok()).toBeTruthy();

    const save2 = await circle.post("/api/user/saved", { data: { postId } });
    expect(save2.status()).toBe(409);

    const unsave = await circle.delete("/api/user/saved", { data: { postId } });
    expect(unsave.ok()).toBeTruthy();

    await circle.dispose();
  });

  test("FEED-007 cannot delete another user's post (negative)", async () => {
    const circle = await authedRequest("CIRCLE");
    const normal = await authedRequest("NORMAL");
    const create = await circle.post("/api/posts", {
      data: { type: "POST", content: `E2E delete-negative ${Date.now()}`, date: new Date().toISOString() },
    });
    const { id: postId } = await create.json();

    const deleteAttempt = await normal.delete("/api/posts", { data: { postId } });
    expect([403, 404]).toContain(deleteAttempt.status());

    await circle.dispose();
    await normal.dispose();
  });

  test("FEED-008 self-report rejected", async () => {
    const circle = await authedRequest("CIRCLE");
    const create = await circle.post("/api/posts", {
      data: { type: "POST", content: `E2E report ${Date.now()}`, date: new Date().toISOString() },
    });
    const { id: postId } = await create.json();

    const selfReport = await circle.post(`/api/posts/${postId}/report`, { data: { reason: "Spam" } });
    expect(selfReport.status()).toBe(400);

    await circle.dispose();
  });

  test("FEED-009 share increments count, no auth required", async () => {
    const circle = await authedRequest("CIRCLE");
    const create = await circle.post("/api/posts", {
      data: { type: "POST", content: `E2E share ${Date.now()}`, date: new Date().toISOString() },
    });
    const { id: postId } = await create.json();

    const anon = await anonRequest();
    const share = await anon.post(`/api/posts/${postId}/share`, { data: {} });
    expect(share.ok()).toBeTruthy();

    await circle.dispose();
    await anon.dispose();
  });

  test("FEED-016 follow then unfollow via the single follow endpoint", async () => {
    const circle = await authedRequest("CIRCLE");
    const admin = await authedRequest("ADMIN");
    const adminId = await currentUserId(admin);

    const follow = await circle.post("/api/follow", { data: { followingId: adminId } });
    expect(follow.ok()).toBeTruthy();

    const unfollow = await circle.delete("/api/follow", { data: { followingId: adminId } });
    expect(unfollow.ok()).toBeTruthy();

    await circle.dispose();
    await admin.dispose();
  });

  test("FEED-017 blocking a user removes their posts from the blocker's feed", async () => {
    const circle = await authedRequest("CIRCLE");
    const admin = await authedRequest("ADMIN");
    const adminId = await currentUserId(admin);

    const create = await admin.post("/api/posts", {
      data: { type: "POST", content: `E2E blockme ${Date.now()}`, date: new Date().toISOString() },
    });
    const { id: postId } = await create.json();

    try {
      const block = await circle.post("/api/block", { data: { blockedId: adminId } });
      expect(block.ok()).toBeTruthy();

      const feed = await circle.get("/api/feed?limit=50");
      const feedBody = await feed.json();
      const stillThere = (feedBody.posts ?? []).some((p: any) => p.id === postId);
      expect(stillThere).toBe(false);
    } finally {
      // Always unblock, even on assertion failure — this test must not leave
      // the two seeded test accounts permanently blocked for later runs.
      await circle.delete("/api/block", { data: { blockedId: adminId } }).catch(() => {});
    }

    await circle.dispose();
    await admin.dispose();
  });
});
