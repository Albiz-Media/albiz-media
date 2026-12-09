import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { sendLikeEmail } from "@/lib/circle-email-service";
import { sendPushToUser } from "@/lib/fcm-send";
import { rateLimit } from "@/lib/rate-limit";
import { publishToUser } from "@/lib/realtime-publish";

function parseStat(s: string): number {
  if (!s) return 0;
  const clean = s.replace(/,/g, "").trim().toLowerCase();
  if (clean.endsWith("m")) return Math.round(parseFloat(clean) * 1_000_000);
  if (clean.endsWith("k")) return Math.round(parseFloat(clean) * 1_000);
  return parseInt(clean) || 0;
}

function formatStat(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(Math.max(0, n));
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authUser = await getAuthUser(request);
  if (!authUser) return unauthorized();

  // Rate limit: 60 like/unlike actions per minute per user
  const likeLimit = await rateLimit(`like:${authUser.id}`, 60, 60 * 1000);
  if (!likeLimit.allowed) {
    return NextResponse.json(likeLimit.error, {
      status: 429,
      headers: { "Retry-After": String(Math.ceil((likeLimit.resetAt - Date.now()) / 1000)) },
    });
  }

  try {
    const { id } = await params;
    const postId = Number(id);
    if (!postId) return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });

    const { action } = await request.json();
    const userId = authUser.id;
    if (action !== "like" && action !== "unlike") {
      return NextResponse.json({ error: "Action must be 'like' or 'unlike'" }, { status: 400 });
    }

    const rows = await prisma.$queryRaw<any[]>`SELECT likes, "userId" as "ownerId" FROM "Post" WHERE id = ${postId} LIMIT 1`;
    if (!rows.length) return NextResponse.json({ error: "Post not found" }, { status: 404 });

    // Don't allow post owner to like their own post
    if (userId && rows[0].ownerId === userId) {
      return NextResponse.json({ likes: rows[0].likes, liked: false, skipped: "own_content" });
    }

    let diff = 0;
    if (action === "like" && userId) {
      // Add like record (ignore if already exists)
      const affected = await prisma.$executeRaw`INSERT INTO "PostLike" ("postId", "userId") VALUES (${postId}, ${userId}) ON CONFLICT ("postId", "userId") DO NOTHING`;
      if (affected > 0) diff = 1;

      // X-algorithm: record engagement signal for personalization
      // Only when the like was actually new (D6): retries / double-taps must not
      // inflate the signal.
      if (affected > 0) {
        await prisma.$executeRaw`INSERT INTO "PostEngagement" ("userId", "postId", action, "createdAt") VALUES (${userId}, ${postId}, 'like', NOW())`;
      }

      // Create notification + email for post owner
      if (affected > 0 && rows[0].ownerId !== userId) {
        try {
          const owner = await prisma.user.findUnique({
            where: { id: rows[0].ownerId },
            select: { name: true, email: true, notificationPrefs: true },
          });
          const prefs = owner?.notificationPrefs as any;
          const postRows = await prisma.$queryRaw<any[]>`SELECT title, content, image FROM "Post" WHERE id = ${postId} LIMIT 1`;
          if (postRows.length) {
            const post = postRows[0];
            const plainContent = (post.content || "").replace(/<[^>]*>?/gm, '').replace(/&nbsp;/g, ' ').trim();
            const postPreview = post.title || plainContent.substring(0, 100) || "";
            const postImage = post.image || "";

            // Push notification
            const pushEnabled = prefs?.push?.likes ?? true;
            if (pushEnabled) {
              await prisma.$executeRaw`
                INSERT INTO "Notification" (type, "userId", "recipientId", time, "group", unread, "postPreview", "postImage", "postId")
                VALUES ('LIKE', ${userId}, ${rows[0].ownerId}, NOW(), 'TODAY', true, ${postPreview}, ${postImage}, ${postId})
                ON CONFLICT (type, "userId", "recipientId", "postId") DO NOTHING
              `;
              publishToUser(rows[0].ownerId, "notification:new", {});
            }

            const liker = await prisma.user.findUnique({
              where: { id: userId },
              select: { name: true, handle: true },
            });

            // Browser push
            if (pushEnabled && liker) {
              sendPushToUser(rows[0].ownerId, {
                title: `${liker.name} liked your post`,
                body: postPreview.substring(0, 100) || "View the post",
                url: `/posts/${postId}`,
              }).catch(() => {});
            }

            // Email notification
            const emailEnabled = prefs?.email?.likes ?? false;
            if (emailEnabled && owner?.email && liker) {
              sendLikeEmail({
                recipientEmail: owner.email,
                recipientName: owner.name,
                likerName: liker.name,
                likerHandle: liker.handle,
                postPreview,
                postImage: postImage || undefined,
                postId,
              }).catch(() => {});
            }
          }
        } catch (notifErr) {
          console.error("Error creating like notification:", notifErr);
        }
      }
    } else if (action === "unlike" && userId) {
      // Remove like record
      const affected = await prisma.$executeRaw`DELETE FROM "PostLike" WHERE "postId" = ${postId} AND "userId" = ${userId}`;
      if (affected > 0) {
        diff = -1;
        // An unliked post must no longer count as a like signal (D6).
        await prisma.$executeRaw`DELETE FROM "PostEngagement" WHERE "userId" = ${userId} AND "postId" = ${postId} AND action = 'like'`.catch(() => {});
      }
    }

    // Count actual likes from PostLike table (authoritative source)
    const countRows = await prisma.$queryRaw<any[]>`SELECT COUNT(*)::int as count FROM "PostLike" WHERE "postId" = ${postId}`;
    const realCount = countRows[0]?.count || 0;
    const formatted = formatStat(realCount);

    if (diff !== 0) {
      await prisma.$executeRaw`UPDATE "Post" SET likes = ${formatted}, "likesCount" = ${realCount} WHERE id = ${postId}`;
    }

    return NextResponse.json({ likes: formatted, liked: action === "like" });
  } catch (err: any) {
    console.error("Like error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
