import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/app/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { isRecFlagEnabled } from "@/lib/rec-flags";
import { getTopic } from "@/app/lib/algorithm/taxonomy";

// "Show less about this topic" / "Show fewer posts from this author" (plan 5.2, 4.8).
// Stored in UserPreferenceOverride (not the public UserInterest). Behind `batch_events`;
// the values are consumed by ranking v2 (Phase 7). Overrides expire after 180 days.
const MAX_OVERRIDES = 200;
const TTL_DAYS = 180;

async function gate(req: NextRequest) {
  if (!(await isRecFlagEnabled("batch_events"))) return { res: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const user = await getAuthUser(req).catch(() => null);
  if (!user) return { res: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const rl = await rateLimit(`rec-feedback:${user.id}`, 30, 60_000);
  if (!rl.allowed) return { res: NextResponse.json({ error: "Too many requests" }, { status: 429 }) };
  return { user };
}

export async function GET(req: NextRequest) {
  const g = await gate(req); if (!g.user) return g.res!;
  const rows = await prisma.$queryRaw<any[]>`
    SELECT kind, key, direction, "createdAt" FROM "UserPreferenceOverride"
    WHERE "userId" = ${g.user.id} AND ("expiresAt" IS NULL OR "expiresAt" > NOW()) ORDER BY "createdAt" DESC`;
  return NextResponse.json({ overrides: rows });
}

export async function POST(req: NextRequest) {
  const g = await gate(req); if (!g.user) return g.res!;
  const body = await req.json().catch(() => null);
  const kind = body?.kind;
  if (kind !== "topic" && kind !== "author") return NextResponse.json({ error: "kind must be topic or author" }, { status: 400 });
  let key: string;
  if (kind === "topic") {
    key = String(body?.key ?? "").toLowerCase();
    if (!getTopic(key)) return NextResponse.json({ error: "Unknown topic" }, { status: 400 });
  } else {
    const id = parseInt(String(body?.key), 10);
    if (!Number.isInteger(id) || id <= 0 || id === g.user.id) return NextResponse.json({ error: "Invalid author" }, { status: 400 });
    const exists = await prisma.$queryRaw<{ id: number }[]>`SELECT id FROM "User" WHERE id = ${id}`;
    if (!exists.length) return NextResponse.json({ error: "Author not found" }, { status: 404 });
    key = String(id);
  }
  const count = await prisma.$queryRaw<{ n: number }[]>`SELECT COUNT(*)::int AS n FROM "UserPreferenceOverride" WHERE "userId" = ${g.user.id}`;
  if ((count[0]?.n ?? 0) >= MAX_OVERRIDES) return NextResponse.json({ error: "Too many preferences" }, { status: 409 });
  await prisma.$executeRaw`
    INSERT INTO "UserPreferenceOverride" ("userId", kind, key, direction, "createdAt", "expiresAt")
    VALUES (${g.user.id}, ${kind}, ${key}, 'less', NOW(), NOW() + (${TTL_DAYS} || ' days')::interval)
    ON CONFLICT ("userId", kind, key) DO UPDATE SET direction = 'less', "createdAt" = NOW(), "expiresAt" = NOW() + (${TTL_DAYS} || ' days')::interval`;
  return NextResponse.json({ success: true }, { status: 201 });
}

// Undo.
export async function DELETE(req: NextRequest) {
  const g = await gate(req); if (!g.user) return g.res!;
  const body = await req.json().catch(() => null);
  if ((body?.kind !== "topic" && body?.kind !== "author") || !body?.key) return NextResponse.json({ error: "kind and key required" }, { status: 400 });
  await prisma.$executeRaw`DELETE FROM "UserPreferenceOverride" WHERE "userId" = ${g.user.id} AND kind = ${body.kind} AND key = ${String(body.key).toLowerCase()}`;
  return NextResponse.json({ success: true });
}
