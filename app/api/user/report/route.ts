import { NextRequest, NextResponse } from "next/server";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { fileUserReport } from "@/lib/user-report";

// POST /api/user/report  body: { reportedId: number, reason: string, description?: string }
// Reports a whole account (fake, impersonating, spam, ...) to the Albiz team. Shares its limit
// with post and comment reports: 10 per 10 minutes.
export async function POST(req: NextRequest) {
  const authUser = await getAuthUser(req);
  if (!authUser) return unauthorized();

  const limit = await rateLimit(`report:${authUser.id}`, 10, 10 * 60 * 1000);
  if (!limit.allowed) return NextResponse.json({ error: "Too many reports. Try again later." }, { status: 429 });

  const body = await req.json().catch(() => ({}));
  const reportedId = Number(body?.reportedId);
  if (!Number.isInteger(reportedId) || reportedId <= 0) return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });

  const result = await fileUserReport({
    reportedUserId: reportedId,
    reporterId: authUser.id,
    reason: body?.reason,
    description: typeof body?.description === "string" ? body.description : null,
  });
  if (result.ok) return NextResponse.json({ success: true });

  switch (result.error) {
    case "BAD_REASON":
      return NextResponse.json({ error: "A valid reason is required" }, { status: 400 });
    case "SELF":
      return NextResponse.json({ error: "You can't report your own account" }, { status: 400 });
    case "NOT_FOUND":
      return NextResponse.json({ error: "This account isn't available" }, { status: 404 });
  }
}
