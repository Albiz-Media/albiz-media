import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { idParam, readJson } from "@/server/http/validate";
import { SaveRequestSchema } from "@/server/schemas/content";
import { savePost, unsavePost } from "@/server/services/saved";

// PUT saves to Quick Save (folderId null) or a folder; saving again moves it. DELETE unsaves.
export const PUT = mobileRoute<{ postId: string }>(async ({ request, params }) => {
  const { userId } = await requireMobileUser(request);
  const { folderId } = await readJson(request, SaveRequestSchema);
  return ok(await savePost(userId, idParam(params.postId, "This story"), folderId));
});

export const DELETE = mobileRoute<{ postId: string }>(async ({ request, params }) => {
  const { userId } = await requireMobileUser(request);
  return ok(await unsavePost(userId, idParam(params.postId, "This story")));
});
