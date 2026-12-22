import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { idParam, readJson } from "@/server/http/validate";
import { PersonReportRequestSchema } from "@/server/schemas/people";
import { reportPerson } from "@/server/services/safety";

// Reports the account itself to the Albiz team (the website's route, reasons and limit).
export const POST = mobileRoute<{ id: string }>(async ({ request, params }) => {
  const { userId } = await requireMobileUser(request);
  const { reason, details } = await readJson(request, PersonReportRequestSchema);
  return ok(await reportPerson(userId, idParam(params.id, "This account"), reason, details));
});
