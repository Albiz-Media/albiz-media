import { prisma } from "@/lib/prisma";
import { notifyAdmin } from "@/lib/admin-notifier";
import { logActivity } from "@/lib/activity-logger";

/**
 * Records a member's report for an admin to review. The post stays visible: only
 * an admin hides or removes it, so one report cannot silence anyone.
 */
export async function fileContentReport(input: {
  post: { id: number; title: string | null };
  reporterId: number;
  reason: string;
  description?: string | null;
}) {
  const { post, reporterId, reason, description = null } = input;
  const key = { postId_reporterId: { postId: post.id, reporterId } };
  const earlier = await prisma.contentReport.findUnique({ where: key, select: { status: true } });

  const report = await prisma.contentReport.upsert({
    where: key,
    create: { postId: post.id, reporterId, reason, description, status: "PENDING" },
    update: { reason, description, status: "PENDING" },
  });

  // Reporting again while it still waits updates it without alerting admins twice
  if (earlier?.status === "PENDING") return;

  await notifyAdmin({
    type: "CONTENT_REPORT",
    title: "Post reported",
    message: post.title ? `Post "${post.title}" was reported — ${reason}` : `A post was reported — ${reason}`,
    metadata: { postId: post.id, reportId: report.id, reportedBy: reporterId, reason },
  });
  logActivity({
    eventType: "CONTENT_REPORTED",
    userId: reporterId,
    meta: `reported post #${post.id} for "${reason}"`,
  });
}
