import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { idParam, readJson, readQuery } from "@/server/http/validate";
import { AddCommentRequestSchema, CommentsQuerySchema } from "@/server/schemas/comments";
import { addComment, listComments } from "@/server/services/comments";

// The comments of a story or post, or (with parentId) the replies under one comment.
export const GET = mobileRoute<{ id: string }>(async ({ request, params }) => {
  const { userId } = await requireMobileUser(request);
  return ok(await listComments(userId, idParam(params.id, "This post"), readQuery(request, CommentsQuerySchema)));
});

// Writes a comment, or a reply with parentId, with the website's limits.
export const POST = mobileRoute<{ id: string }>(async ({ request, params }) => {
  const { userId } = await requireMobileUser(request);
  const body = await readJson(request, AddCommentRequestSchema);
  return ok(await addComment(userId, idParam(params.id, "This post"), body), { status: 201 });
});
