import { prisma } from "@/lib/prisma";
import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { ApiError } from "@/server/http/errors";
import { mobileRoute } from "@/server/http/handler";
import { limit } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { readJson } from "@/server/http/validate";
import { DeactivateAccountRequestSchema } from "@/server/schemas/auth";
import { deactivateAccount } from "@/server/services/account-deactivation";
import { confirmIdentity } from "@/server/services/identity";

// Hides the account until its owner signs in again. Accounts without a password confirm
// with the code from POST /me/delete-code.
export const POST = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  await limit(`account-deactivate:${userId}`, 5, 15 * 60_000);
  const proof = await readJson(request, DeactivateAccountRequestSchema);

  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!(await confirmIdentity(user, proof))) {
    throw new ApiError("INVALID_CREDENTIALS", user.password ? "Wrong password." : "The code is wrong or has expired.");
  }
  await deactivateAccount(userId);
  return ok({ done: true });
});
