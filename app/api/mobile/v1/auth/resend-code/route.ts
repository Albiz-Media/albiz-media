import { mobileRoute } from "@/server/http/handler";
import { limitByIp } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { readJson } from "@/server/http/validate";
import { EmailRequestSchema } from "@/server/schemas/auth";
import { resendSignUpCode } from "@/server/services/mobile-auth";

export const POST = mobileRoute(async ({ request }) => {
  await limitByIp(request, "resend-verification", 5, 15 * 60_000);
  const { email } = await readJson(request, EmailRequestSchema);
  await resendSignUpCode(email);
  return ok({ sent: true }); // the same answer whether or not the account exists
});
