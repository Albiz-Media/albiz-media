import { after, NextRequest } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { crossOrigin, readBody, reply, sourceOf } from "@/server/admin-auth/http";
import { requestAdminPasswordReset } from "@/server/admin-auth/password-reset";

// PUBLIC BY NATURE: "I forgot my password". The answer is the same for every address (an admin,
// someone else, or nobody), and the lookup and the email happen after the answer is sent.
export async function POST(request: NextRequest) {
  const blocked = crossOrigin(request);
  if (blocked) return blocked;

  const { ip } = sourceOf(request);
  const limit = await rateLimit(`admin-forgot:ip:${ip ?? "unknown"}`, 5, 15 * 60_000);
  if (!limit.allowed) {
    const response = reply({ error: "Too many requests. Try again in a few minutes.", reason: "throttled" }, 429);
    response.headers.set("retry-after", String(Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000))));
    return response;
  }

  const body = await readBody(request);
  if (!body || typeof body.email !== "string" || !body.email.trim()) return reply({ error: "Enter your email.", reason: "invalid" }, 400);

  after(() => requestAdminPasswordReset(body.email).catch((err) => console.error("[admin-forgot-password]", err)));
  return reply({ success: true });
}
