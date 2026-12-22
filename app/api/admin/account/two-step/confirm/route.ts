import { NextRequest } from "next/server";
import { requireAdminSession } from "@/app/lib/auth-guards";
import { readBody, reply } from "@/server/admin-auth/http";
import { confirmEnableFor } from "@/server/admin-auth/two-step";

// Checks the emailed code and turns two-step verification on.
export async function POST(request: NextRequest) {
  const guard = await requireAdminSession(request);
  if (guard.error) return guard.error;
  const body = await readBody(request);
  if (!body) return reply({ error: "Enter the 6-digit code.", reason: "invalid" }, 400);
  return confirmEnableFor(guard.user.id, body.code, request);
}
