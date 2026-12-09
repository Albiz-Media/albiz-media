import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/app/lib/auth";
import { isRecFlagEnabled } from "@/lib/rec-flags";
import { getTopic } from "@/app/lib/algorithm/taxonomy";

// "What we think you like" (plan 6.6). Private to the owner. Behind `batch_events` (404 when off).
async function gate(req: NextRequest) {
  if (!(await isRecFlagEnabled("batch_events"))) return { res: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const user = await getAuthUser(req).catch(() => null);
  if (!user) return { res: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  return { user };
}

export async function GET(req: NextRequest) {
  const g = await gate(req); if (!g.user) return g.res!;
  const rows = await prisma.$queryRaw<{ kind: string; key: string; score: number }[]>`
    SELECT kind, key, (0.6 * "shortScore" + 0.4 * "longScore" - LEAST("negScore", 8)) AS score
    FROM "UserAffinity" WHERE "userId" = ${g.user.id} AND kind IN ('topic','author')
    ORDER BY score DESC`;
  const topics = rows.filter(r => r.kind === "topic" && r.score > 0).slice(0, 8)
    .map(r => ({ key: r.key, label: getTopic(r.key)?.label ?? r.key })).filter(t => getTopic(t.key));
  const authorIds = rows.filter(r => r.kind === "author" && r.score > 0).slice(0, 5).map(r => Number(r.key));
  const authors = authorIds.length
    ? await prisma.$queryRaw<{ id: number; name: string }[]>`SELECT id, name FROM "User" WHERE id = ANY(${authorIds}::int[])`
    : [];
  return NextResponse.json({ topics, authors: authors.map(a => ({ key: String(a.id), label: a.name })) });
}

// Remove one inferred item. It is deleted now and not inferred again (override direction 'remove').
export async function DELETE(req: NextRequest) {
  const g = await gate(req); if (!g.user) return g.res!;
  const body = await req.json().catch(() => null);
  const kind = body?.kind, key = String(body?.key ?? "");
  if ((kind !== "topic" && kind !== "author") || !key) return NextResponse.json({ error: "kind and key required" }, { status: 400 });
  await prisma.$executeRaw`DELETE FROM "UserAffinity" WHERE "userId" = ${g.user.id} AND kind = ${kind} AND key = ${key}`;
  await prisma.$executeRaw`
    INSERT INTO "UserPreferenceOverride" ("userId", kind, key, direction, "createdAt", "expiresAt") VALUES (${g.user.id}, ${kind}, ${key}, 'remove', NOW(), NULL)
    ON CONFLICT ("userId", kind, key) DO UPDATE SET direction = 'remove', "createdAt" = NOW(), "expiresAt" = NULL`;
  return NextResponse.json({ success: true });
}
