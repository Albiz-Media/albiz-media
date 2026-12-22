import { mobileRoute } from "@/server/http/handler";
import { limitByIp } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { readJson } from "@/server/http/validate";
import { ChallengeRequestSchema } from "@/server/schemas/auth";
import { resendTwoFactor } from "@/server/services/mobile-auth";

export const POST = mobileRoute(async ({ request }) => {
  await limitByIp(request, "2fa-resend", 10, 15 * 60_000);
  const { challengeToken } = await readJson(request, ChallengeRequestSchema);
  await resendTwoFactor(challengeToken);
  return ok({ sent: true });
});
