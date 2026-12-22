import { NextRequest } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { crossOrigin, readBody, reply, sourceOf } from "@/server/admin-auth/http";
import { isResetLinkValid, resetAdminPassword } from "@/server/admin-auth/password-reset";

// PUBLIC BY NATURE: needs the one-time link from the reset email. Without `password` it only says
// whether the link is still good (so the page can show "expired" at once); with it, it sets the
// new password, ends every session of the account and lifts the sign-in pause.
export async function POST(request: NextRequest) {
  const blocked = crossOrigin(request);
  if (blocked) return blocked;

  const { ip } = sourceOf(request);
  const limit = await rateLimit(`admin-reset:ip:${ip ?? "unknown"}`, 20, 15 * 60_000);
  if (!limit.allowed) {
    const response = reply({ error: "Too many attempts. Try again in a few minutes.", reason: "throttled" }, 429);
    response.headers.set("retry-after", String(Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000))));
    return response;
  }

  const body = await readBody(request);
  if (!body) return reply({ error: "That link is not valid.", reason: "link" }, 400);

  if (body.password === undefined) {
    return (await isResetLinkValid(body.token))
      ? reply({ valid: true })
      : reply({ error: "That link has expired or was already used.", reason: "link" }, 400);
  }

  const result = await resetAdminPassword({ token: body.token, password: body.password });
  if (result.kind === "done") return reply({ success: true });
  if (result.reason === "link") return reply({ error: "That link has expired or was already used.", reason: "link" }, 400);
  return reply({ error: result.message, reason: "password" }, 400);
}
