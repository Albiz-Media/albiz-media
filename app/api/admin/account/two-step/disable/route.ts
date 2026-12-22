import { NextRequest } from "next/server";
import { requireAdminSession } from "@/app/lib/auth-guards";
import { readBody, reply } from "@/server/admin-auth/http";
import { disableFor } from "@/server/admin-auth/two-step";

// Turns two-step verification off. Needs the password, so a signed-in browser left open is not enough.
export async function POST(request: NextRequest) {
  const guard = await requireAdminSession(request);
  if (guard.error) return guard.error;
  const body = await readBody(request);
  if (!body) return reply({ error: "Enter your password.", reason: "invalid" }, 400);
  return disableFor(guard.user.id, body.password, request);
}
