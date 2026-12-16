import { prisma } from "@/lib/prisma";
import { notifyAdmin } from "@/lib/admin-notifier";
import { logActivity } from "@/lib/activity-logger";

/**
 * Records a member's report for an admin to review. The post stays visible: only
 * an admin hides or removes it, so one report cannot silence anyone.
 *
 * With `comment`, the report is about that one comment on the post. One report per person per post,
 * and one per person per comment; reporting again while it still waits updates it.
 */
export async function fileContentReport(input: {
  post: { id: number; title: string | null };
  reporterId: number;
  reason: string;
  description?: string | null;
  comment?: { id: number; text: string } | null;
}) {
  const { post, reporterId, reason, description = null, comment = null } = input;
  const commentId = comment?.id ?? null;
  // Postgres treats NULLs as different, so the post-level case is looked up by hand, not by the unique key.
  const earlier = await prisma.contentReport.findFirst({ where: { postId: post.id, reporterId, commentId }, select: { id: true, status: true } });

  const report = earlier
    ? await prisma.contentReport.update({ where: { id: earlier.id }, data: { reason, description, status: "PENDING" } })
    : await prisma.contentReport.create({ data: { postId: post.id, reporterId, commentId, reason, description, status: "PENDING" } });

  // Reporting again while it still waits updates it without alerting admins twice
  if (earlier?.status === "PENDING") return;

  const snippet = comment ? comment.text.replace(/\s+/g, " ").trim().slice(0, 80) : "";
  await notifyAdmin({
    type: "CONTENT_REPORT",
    title: comment ? "Comment reported" : "Post reported",
    message: comment
      ? `A comment on ${post.title ? `"${post.title}"` : "a post"} was reported — ${reason}: "${snippet}"`
      : post.title
        ? `Post "${post.title}" was reported — ${reason}`
        : `A post was reported — ${reason}`,
    metadata: { postId: post.id, reportId: report.id, reportedBy: reporterId, reason, ...(commentId ? { commentId } : {}) },
  });
  logActivity({
    eventType: "CONTENT_REPORTED",
    userId: reporterId,
    meta: commentId ? `reported comment #${commentId} on post #${post.id} for "${reason}"` : `reported post #${post.id} for "${reason}"`,
  });
}
