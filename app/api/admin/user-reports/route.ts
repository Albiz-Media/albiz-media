import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminSession } from "@/app/lib/auth-guards";
import { blobStorageService } from "@/lib/blob-storage";
import { logActivity } from "@/lib/activity-logger";
import { extractIp } from "@/lib/audit";
import { banUsers } from "@/lib/user-ban";

const STATUSES = ["PENDING", "DISMISSED", "ACTION_TAKEN", "ALL"] as const;

/**
 * Reported accounts, one entry per account, the most recently reported first (the same grouping
 * as reported posts). `status` filters the reports: PENDING (default), DISMISSED, ACTION_TAKEN, ALL.
 */
export async function GET(request: NextRequest) {
  const guard = await requireAdminSession(request);
  if (guard.error) return guard.error;

  const { searchParams } = new URL(request.url);
  const asked = (searchParams.get("status") || "PENDING").toUpperCase();
  const status = (STATUSES as readonly string[]).includes(asked) ? asked : "PENDING";
  const page = Math.max(1, parseInt(searchParams.get("page") || "1") || 1);
  const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "15") || 15));
  const where = status === "ALL" ? {} : { status: status as "PENDING" | "DISMISSED" | "ACTION_TAKEN" };

  const groups = await prisma.userReport.groupBy({
    by: ["reportedUserId"],
    where,
    _max: { updatedAt: true },
    orderBy: [{ _max: { updatedAt: "desc" } }, { reportedUserId: "desc" }],
  });
  const total = groups.length;
  const ids = groups.slice((page - 1) * limit, page * limit).map((g) => g.reportedUserId);

  const [people, reports] = ids.length
    ? await Promise.all([
        prisma.user.findMany({
          where: { id: { in: ids } },
          select: { id: true, name: true, handle: true, avatar: true, title: true, role: true, banned: true, banReason: true, joinedDate: true, followersCount: true },
        }),
        prisma.userReport.findMany({
          where: { ...where, reportedUserId: { in: ids } },
          include: {
            reporter: { select: { id: true, name: true, handle: true, avatar: true } },
            resolver: { select: { id: true, name: true, handle: true } },
          },
          orderBy: { updatedAt: "desc" },
        }),
      ])
    : [[], []];
  const personById = new Map(people.map((p) => [p.id, p]));

  const data = ids.map((id) => {
    const mine = reports.filter((r) => r.reportedUserId === id);
    const person = personById.get(id);
    const reasons: Record<string, number> = {};
    for (const r of mine) reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;
    return {
      user: person ? { ...person, avatar: blobStorageService.resolveMediaUrl(person.avatar) } : null,
      reportCount: mine.length,
      reasons: Object.entries(reasons).map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count),
      reports: mine.map((r) => ({ ...r, reporter: { ...r.reporter, avatar: blobStorageService.resolveMediaUrl(r.reporter.avatar) } })),
      latestReportedAt: mine[0]?.updatedAt ?? null,
    };
  });

  return NextResponse.json({ success: true, data, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
}

/**
 * Closes the waiting reports about one account. `dismiss`: nothing wrong (reports DISMISSED).
 * `ban`: bans the account the usual way (signed out everywhere, domain offline) and marks the
 * reports ACTION_TAKEN.
 */
export async function PATCH(request: NextRequest) {
  const guard = await requireAdminSession(request);
  if (guard.error) return guard.error;
  const admin = guard.user;

  const body = await request.json().catch(() => ({}));
  const userId = Number(body?.userId);
  const action = body?.action;
  const note = typeof body?.reason === "string" ? body.reason.trim().slice(0, 500) : "";
  if (!Number.isInteger(userId) || userId <= 0) return NextResponse.json({ error: "userId is required" }, { status: 400 });
  if (action !== "dismiss" && action !== "ban") return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  if (userId === admin.id) return NextResponse.json({ error: "You can't act on your own account here" }, { status: 400 });

  const person = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true } });
  if (!person) return NextResponse.json({ error: "User not found" }, { status: 404 });
  if (action === "ban" && person.role === "ADMIN") return NextResponse.json({ error: "Admins can't be banned from here" }, { status: 400 });

  const now = new Date();
  if (action === "ban") await banUsers([userId], note || null, admin.id, extractIp(request));
  const closed = await prisma.userReport.updateMany({
    where: { reportedUserId: userId, status: "PENDING" },
    data: {
      status: action === "ban" ? "ACTION_TAKEN" : "DISMISSED",
      resolvedBy: admin.id,
      resolvedAt: now,
      resolution: note || (action === "ban" ? "Account banned" : "Account reviewed and found compliant"),
    },
  });
  logActivity({
    eventType: "CONTENT_MODERATED",
    userId: admin.id,
    meta: action === "ban" ? `banned account #${userId} after ${closed.count} report(s)` : `dismissed ${closed.count} report(s) on account #${userId}`,
  });
  return NextResponse.json({ success: true, closed: closed.count });
}
