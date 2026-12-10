import { test, expect } from "../fixtures";
import { authedRequest, currentUserId } from "../helpers";

// docs/qa-test-cases.md MSG-00x. The doc's stated precondition ("A
// follows/can message B") is not what the server actually enforces —
// app/api/conversations/route.ts requires BOTH participants to be
// CIRCLE or ADMIN role, with no follow-relationship check at all. Using the
// CIRCLE and ADMIN captured sessions accordingly.
// Requires: e2e/.auth/CIRCLE.json and e2e/.auth/ADMIN.json.

test.describe("Messaging — MSG-00x", () => {
  test("MSG-001 send a direct message, recipient sees it", async () => {
    const circle = await authedRequest("CIRCLE");
    const admin = await authedRequest("ADMIN");
    const adminId = await currentUserId(admin);
    const circleId = await currentUserId(circle);

    const text = `E2E message ${Date.now()}`;
    const send = await circle.post("/api/conversations", { data: { toUserId: adminId, text } });
    expect(send.ok()).toBeTruthy();
    const sendBody = await send.json();
    expect(sendBody.conversationId).toBeTruthy();

    // Each side of a conversation is its own row (app/api/conversations/route.ts's
    // senderConvo/recipientConvo upserts), with its own id — the sender's
    // conversationId is never the id the recipient sees for the same thread.
    // Match the recipient's row by the other participant (userId) instead.
    const inbox = await admin.get("/api/conversations");
    const inboxBody = await inbox.json();
    const thread = (inboxBody.conversations ?? []).find((c: any) => c.userId === circleId);
    expect(thread).toBeTruthy();
    expect((thread.messages ?? []).some((m: any) => m.text === text)).toBe(true);

    await circle.dispose();
    await admin.dispose();
  });

  test("MSG-001b self-message rejected", async () => {
    const circle = await authedRequest("CIRCLE");
    const circleId = await currentUserId(circle);
    const res = await circle.post("/api/conversations", { data: { toUserId: circleId, text: "talking to myself" } });
    expect(res.status()).toBe(400);
    await circle.dispose();
  });

  test("MSG-003 edit then delete a sent message", async () => {
    const circle = await authedRequest("CIRCLE");
    const admin = await authedRequest("ADMIN");
    const adminId = await currentUserId(admin);

    const send = await circle.post("/api/conversations", { data: { toUserId: adminId, text: "original text" } });
    const { messageId } = await send.json();

    const edit = await circle.patch(`/api/messages/${messageId}`, { data: { text: "edited text" } });
    expect(edit.ok()).toBeTruthy();

    const del = await circle.delete(`/api/messages/${messageId}`);
    expect(del.ok()).toBeTruthy();

    await circle.dispose();
    await admin.dispose();
  });

  test("MSG-004 invalid attachment extension rejected (.exe)", async () => {
    const circle = await authedRequest("CIRCLE");
    const res = await circle.post("/api/upload", {
      multipart: {
        category: "messages",
        file: {
          name: "payload.exe",
          mimeType: "application/octet-stream",
          buffer: Buffer.from("not actually an executable, just test bytes"),
        },
      },
    });
    expect(res.status()).toBe(400);
    await circle.dispose();
  });

  test("MSG-005 save then unsave a message", async () => {
    const circle = await authedRequest("CIRCLE");
    const admin = await authedRequest("ADMIN");
    const adminId = await currentUserId(admin);

    const send = await circle.post("/api/conversations", { data: { toUserId: adminId, text: "save me" } });
    const { messageId } = await send.json();

    const save = await circle.post(`/api/messages/${messageId}/save`);
    expect(save.ok()).toBeTruthy();

    const saved = await circle.get("/api/messages/saved");
    const savedBody = await saved.json();
    const found = (savedBody.messages ?? []).some((m: any) => m.id === messageId);
    expect(found).toBe(true);

    const unsave = await circle.delete(`/api/messages/${messageId}/save`);
    expect(unsave.ok()).toBeTruthy();

    await circle.dispose();
    await admin.dispose();
  });

  test("MSG-006 search within a conversation", async () => {
    const circle = await authedRequest("CIRCLE");
    const admin = await authedRequest("ADMIN");
    const adminId = await currentUserId(admin);

    const token = `e2esearchmsg${Date.now()}`;
    const send = await circle.post("/api/conversations", { data: { toUserId: adminId, text: `find me ${token}` } });
    const { conversationId } = await send.json();

    const found = await circle.get(`/api/messages/search?conversationId=${conversationId}&q=${token}`);
    expect(found.ok()).toBeTruthy();
    const foundBody = await found.json();
    expect(foundBody.results.some((m: any) => m.text.includes(token))).toBe(true);

    const noMatch = await circle.get(`/api/messages/search?conversationId=${conversationId}&q=${token}zzz`);
    expect((await noMatch.json()).results).toEqual([]);

    // IDOR guard: ADMIN is a real participant but not the owner of THIS
    // conversation row (participantId = circle's own view) — must be 404, not leak.
    const asNonOwner = await admin.get(`/api/messages/search?conversationId=${conversationId}&q=${token}`);
    expect(asNonOwner.status()).toBe(404);

    await circle.dispose();
    await admin.dispose();
  });

  test("MSG-009 mark all notifications read", async () => {
    const admin = await authedRequest("ADMIN");
    const res = await admin.patch("/api/notifications", { data: { action: "mark_all_read" } });
    expect(res.ok()).toBeTruthy();

    const list = await admin.get("/api/notifications");
    const items = await list.json();
    const stillUnread = Array.isArray(items) ? items.some((n: any) => n.unread) : false;
    expect(stillUnread).toBe(false);

    await admin.dispose();
  });
});
