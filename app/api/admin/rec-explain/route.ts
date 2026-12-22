import { requireAdminSession } from "@/app/lib/auth-guards";
import { NextRequest, NextResponse } from "next/server";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { prisma } from "@/lib/prisma";

// Admin-only "explain this feed" (plan 9.2): the most recent feed sessions of a user with
// the logged position / source / reason of each item. Read-only; access is restricted to ADMIN.
export async function GET(req: NextRequest) {
  const guard = await requireAdminSession(req);
  if (guard.error) return guard.error;
  const user = guard.user;
  const userId = parseInt(req.nextUrl.searchParams.get("userId") ?? "", 10);
  if (!Number.isInteger(userId) || userId <= 0) return NextResponse.json({ error: "userId required" }, { status: 400 });
  const sessions = await prisma.$queryRaw<any[]>`
    SELECT id::text AS id, surface, mode, seq, "algoVersion", "configVersion", variant, "createdAt", "itemIds", log
    FROM "FeedSession" WHERE "userId" = ${userId} ORDER BY "createdAt" DESC LIMIT 5`;
  return NextResponse.json({ userId, sessions });
}
