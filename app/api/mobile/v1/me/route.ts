import { prisma } from "@/lib/prisma";
import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { ApiError } from "@/server/http/errors";
import { mobileRoute } from "@/server/http/handler";
import { limit } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { readJson } from "@/server/http/validate";
import { DeleteAccountRequestSchema } from "@/server/schemas/auth";
import { UpdateMeRequestSchema } from "@/server/schemas/people";
import { canDeleteSelf, scheduleDeletion } from "@/server/services/account-deletion";
import { confirmIdentity } from "@/server/services/identity";
import { updateBasics } from "@/server/services/getting-started";
import { updateProfile } from "@/server/services/profile-edit";
import { getProfile } from "@/server/services/mobile-auth";

export const GET = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  return ok(await getProfile(userId));
});

// Getting started (birth year 13+, gender) and Edit profile (name, username, headline, bio,
// location, website). Only the fields sent change.
export const PATCH = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  await limit(`profile-update:${userId}`, 30, 60_000);
  const { birthYear, gender, ...profile } = await readJson(request, UpdateMeRequestSchema);
  if (Object.values(profile).some((value) => value !== undefined)) await updateProfile(userId, profile);
  if (birthYear !== undefined || gender !== undefined) await updateBasics(userId, { birthYear, gender });
  return ok(await getProfile(userId));
});

// Hides the account now and erases it after 30 days. Signing in again cancels it.
export const DELETE = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  await limit(`account-delete:${userId}`, 5, 15 * 60_000);
  const { password, code } = await readJson(request, DeleteAccountRequestSchema);

  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!canDeleteSelf(user.role)) {
    throw new ApiError("FORBIDDEN", "Admin, editor and uploader accounts cannot be deleted here.");
  }
  if (!(await confirmIdentity(user, { password, code }))) {
    throw new ApiError("INVALID_CREDENTIALS", user.password ? "Wrong password." : "The code is wrong or has expired.");
  }
  const result = await scheduleDeletion(userId);
  if (result.status !== "scheduled") throw new ApiError("FORBIDDEN", "This account cannot be deleted here.");
  return ok({ deletionAt: result.deletionAt.toISOString() });
});
