import { prisma } from "@/lib/prisma";
import { notifyAdmin } from "@/lib/admin-notifier";
import { invalidateUserSessions } from "@/app/lib/auth";
import { logActivity } from "@/lib/activity-logger";
import { writeAuditLog } from "@/lib/audit";
import { disableDomain } from "@/lib/domain-service";

/**
 * Bans accounts: marks them banned, signs them out everywhere at once, takes their custom domain
 * offline, and records it (admin notice, activity, audit). The one way to ban, used by the users
 * page and by the reported-accounts queue.
 */
export async function banUsers(userIds: number[], reason: string | null | undefined, actorId: number, ip: string | null) {
  const why = reason || "Violation of platform terms";
  const users = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, handle: true } });
  await prisma.user.updateMany({ where: { id: { in: userIds } }, data: { banned: true, banReason: why } });
  await Promise.all(userIds.map((id) => invalidateUserSessions(id)));
  for (const user of users) {
    notifyAdmin({
      type: "SYSTEM",
      title: "User banned",
      message: `${user.name} (@${user.handle}) was banned — ${why}`,
      metadata: { userId: user.id, action: "ban" },
    });
    logActivity({ eventType: "BAN", userId: user.id, meta: why });
    writeAuditLog({ action: "USER_BAN", actorId, targetId: user.id, targetType: "user", meta: { reason }, ip });
    disableDomain(user.id, "Account was banned", actorId).catch((e) => console.error("[ban] disableDomain failed:", e.message));
  }
  return users;
}
