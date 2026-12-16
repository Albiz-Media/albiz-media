import { NextRequest } from "next/server";
import { crossOrigin, paused, readBody, refusal, reply, sourceOf, withSession, wrongPassword } from "@/server/admin-auth/http";
import { signInWithPassword } from "@/server/admin-auth/sign-in";

// PUBLIC BY NATURE: this is where an admin proves who they are. It checks the password (with
// limits per email and per address), answers the same way for every kind of wrong, and never
// reveals whether an email belongs to an admin.
export async function POST(request: NextRequest) {
  const blocked = crossOrigin(request);
  if (blocked) return blocked;
  const body = await readBody(request);
  if (!body) return refusal("invalid");

  const result = await signInWithPassword({ email: body.email, password: body.password, ...sourceOf(request) });
  if (result.kind === "refused") {
    if (result.reason === "paused") return paused(result.pausedUntil);
    if (result.reason === "invalid") return wrongPassword(result.triesLeft, result.pausedUntil);
    return refusal("throttled");
  }
  if (result.kind === "code") {
    return reply({ next: "code", challenge: result.challenge, emailSent: result.emailSent, maskedEmail: result.maskedEmail });
  }
  return reply({ next: "done" }, 200, withSession(request, result.session));
}
