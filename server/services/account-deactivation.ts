import { logActivity } from "@/lib/activity-logger";
import { disableDomain } from "@/lib/domain-service";
import { prisma } from "@/lib/prisma";
import { endAllSessions } from "@/server/auth/sessions";

// Deactivating from the phone: the same changes as the web's Settings > Deactivate
// (app/api/users/deactivate/route.ts), but with no reactivation date. The account stays
// hidden until its owner signs in again, which `reactivate()` in ./accounts undoes.
// Any role may deactivate their own account, as on the web.

/** The address while deactivated, the web's format. The real one waits in `originalEmail`. */
const placeholderEmail = (userId: number) => `deactivated_${Date.now()}_${userId}@temp.com`;

/** Hides the account and signs it out everywhere. False if it was already hidden. */
export async function deactivateAccount(userId: number): Promise<boolean> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });

  // Only a live account: a second request at the same moment must not keep the placeholder as the address.
  const { count } = await prisma.user.updateMany({
    where: { id: userId, deactivatedAt: null, deletedAt: null },
    data: {
      email: placeholderEmail(userId),
      originalEmail: user.email,
      deactivatedAt: new Date(),
      reactivationDate: null,
      sessionVersion: { increment: 1 }, // also ends browser sign-ins from before sessions were recorded
    },
  });
  if (count === 0) return false;

  await endAllSessions(userId, "DEACTIVATED");

  logActivity({ eventType: "DEACTIVATE", userId, userName: user.name, handle: user.handle, avatar: user.avatar || undefined });
  disableDomain(userId, "Account was deactivated", userId).catch((error) =>
    console.error("[account-deactivation] disableDomain failed:", error),
  );
  return true;
}
