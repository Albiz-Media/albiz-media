import { requireAdminSession } from "@/app/lib/auth-guards";
import { NextRequest, NextResponse } from "next/server";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { prisma } from "@/lib/prisma";

// Admin-only read of the nightly rollups (plan 9.1). ?days=14 (max 90)
export async function GET(req: NextRequest) {
  const guard = await requireAdminSession(req);
  if (guard.error) return guard.error;
  const user = guard.user;
  const days = Math.min(90, Math.max(1, parseInt(req.nextUrl.searchParams.get("days") ?? "14", 10) || 14));
  const rows = await prisma.$queryRaw<any[]>`
    SELECT to_char(date, 'YYYY-MM-DD') AS date, surface, variant, metric, numerator, denominator
    FROM "RecDailyMetric" WHERE date >= (NOW() AT TIME ZONE 'UTC')::date - ${days}::int ORDER BY date`;
  const since = await prisma.$queryRaw<any[]>`
    SELECT metric, to_char(min(date), 'YYYY-MM-DD') AS since FROM "RecDailyMetric" GROUP BY metric`;
  return NextResponse.json({ days, rows, since: Object.fromEntries(since.map(r => [r.metric, r.since])) });
}
