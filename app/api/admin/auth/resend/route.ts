import { NextRequest } from "next/server";
import { crossOrigin, readBody, refusal, reply } from "@/server/admin-auth/http";
import { resendSignInCode } from "@/server/admin-auth/sign-in";

// PUBLIC BY NATURE: sends the sign-in code again (at most 3 per 10 minutes). Needs the signed challenge.
export async function POST(request: NextRequest) {
  const blocked = crossOrigin(request);
  if (blocked) return blocked;
  const body = await readBody(request);
  if (!body) return refusal("invalid");

  const result = await resendSignInCode(body.challenge);
  if (result.kind === "refused") return refusal(result.reason);
  return reply({ emailSent: result.emailSent });
}
