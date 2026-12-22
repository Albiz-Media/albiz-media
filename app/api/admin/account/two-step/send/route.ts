import { NextRequest } from "next/server";
import { requireAdminSession } from "@/app/lib/auth-guards";
import { sendEnableCodeFor } from "@/server/admin-auth/two-step";

// Emails the 6-digit code that turns two-step verification on for the signed-in admin.
export async function POST(request: NextRequest) {
  const guard = await requireAdminSession(request);
  if (guard.error) return guard.error;
  return sendEnableCodeFor(guard.user.id);
}
