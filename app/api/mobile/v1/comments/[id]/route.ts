import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { idParam } from "@/server/http/validate";
import { deleteComment } from "@/server/services/comments";

// Deletes the person's own comment, with the replies under it.
export const DELETE = mobileRoute<{ id: string }>(async ({ request, params }) => {
  const { userId } = await requireMobileUser(request);
  return ok(await deleteComment(userId, idParam(params.id, "This comment")));
});
