import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { readQuery } from "@/server/http/validate";
import { PersonContentQuerySchema } from "@/server/schemas/people";
import { personContent } from "@/server/services/people";

// A person's stories (kind=article) or Circle posts (kind=post), newest first, in pages.
export const GET = mobileRoute<{ id: string }>(async ({ request, params }) => {
  const { userId } = await requireMobileUser(request);
  const query = readQuery(request, PersonContentQuerySchema);
  return ok(await personContent(userId, params.id, query));
});
