import { prisma } from "@/lib/prisma";
import { notifyAdmin } from "@/lib/admin-notifier";
import { logActivity } from "@/lib/activity-logger";
import { PERSON_REPORT_REASONS, type PersonReportReason } from "@/lib/report-reasons";

export type UserReportFailure = "SELF" | "NOT_FOUND" | "BAD_REASON";

export const isPersonReportReason = (value: unknown): value is PersonReportReason =>
  typeof value === "string" && (PERSON_REPORT_REASONS as readonly string[]).includes(value);

/**
 * Records a member's report about a whole account for an admin to review. Nothing happens to the
 * account until an admin acts, so one report can't silence anyone, and the reported person is
 * never told who reported them.
 *
 * One report per person per account: reporting again while it still waits updates it without
 * alerting admins twice. Reporting again after an admin closed it opens it again.
 */
export async function fileUserReport(input: {
  reportedUserId: number;
  reporterId: number;
  reason: string;
  description?: string | null;
}): Promise<{ ok: true } | { ok: false; error: UserReportFailure }> {
  const { reportedUserId, reporterId } = input;
  if (!isPersonReportReason(input.reason)) return { ok: false, error: "BAD_REASON" };
  if (reportedUserId === reporterId) return { ok: false, error: "SELF" };

  const reported = await prisma.user.findUnique({
    where: { id: reportedUserId },
    select: { id: true, name: true, handle: true, deletedAt: true },
  });
  if (!reported || reported.deletedAt) return { ok: false, error: "NOT_FOUND" };

  const reason = input.reason;
  const description = input.description?.trim().slice(0, 500) || null;
  const earlier = await prisma.userReport.findUnique({
    where: { reportedUserId_reporterId: { reportedUserId, reporterId } },
    select: { id: true, status: true },
  });
  const report = await prisma.userReport.upsert({
    where: { reportedUserId_reporterId: { reportedUserId, reporterId } },
    create: { reportedUserId, reporterId, reason, description },
    update: { reason, description, status: "PENDING", resolvedBy: null, resolvedAt: null, resolution: null },
    select: { id: true },
  });

  if (earlier?.status === "PENDING") return { ok: true };

  await notifyAdmin({
    type: "CONTENT_REPORT",
    title: "Account reported",
    message: `${reported.name} (@${reported.handle}) was reported — ${reason}`,
    metadata: { reportedUserId, reportId: report.id, reportedBy: reporterId, reason, kind: "user" },
  });
  logActivity({ eventType: "CONTENT_REPORTED", userId: reporterId, meta: `reported account #${reportedUserId} for "${reason}"` });
  return { ok: true };
}
