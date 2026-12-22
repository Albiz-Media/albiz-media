import { NextRequest } from "next/server";
import { crossOrigin, readBody, refusal, reply, sourceOf, withSession } from "@/server/admin-auth/http";
import { signInWithCode } from "@/server/admin-auth/sign-in";

// PUBLIC BY NATURE: the second step. Needs the signed challenge from /sign-in AND the emailed code.
export async function POST(request: NextRequest) {
  const blocked = crossOrigin(request);
  if (blocked) return blocked;
  const body = await readBody(request);
  if (!body) return refusal("invalid");

  const result = await signInWithCode({ challenge: body.challenge, code: body.code, ...sourceOf(request) });
  if (result.kind === "refused") return refusal(result.reason);
  return reply({ next: "done" }, 200, withSession(request, result.session));
}
