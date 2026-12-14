import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { limit } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { readJson } from "@/server/http/validate";
import { UpdateInterestsRequestSchema } from "@/server/schemas/content";
import { getInterests, setInterests } from "@/server/services/getting-started";

export const GET = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  return ok(await getInterests(userId));
});

// Replaces the person's topics. Unknown topic ids are ignored.
export const PUT = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  await limit(`interests:${userId}`, 30, 60_000);
  const { topics } = await readJson(request, UpdateInterestsRequestSchema);
  return ok(await setInterests(userId, topics));
});
