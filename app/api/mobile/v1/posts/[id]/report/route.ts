import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { idParam, readJson } from "@/server/http/validate";
import { ReportRequestSchema } from "@/server/schemas/people";
import { reportPost } from "@/server/services/safety";

// Reports a story or post to the editors (the website's report queue, reasons and limits).
export const POST = mobileRoute<{ id: string }>(async ({ request, params }) => {
  const { userId } = await requireMobileUser(request);
  const { reason, details } = await readJson(request, ReportRequestSchema);
  return ok(await reportPost(userId, idParam(params.id, "This post"), reason, details));
});
