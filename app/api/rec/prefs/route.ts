import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/app/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { isRecFlagEnabled } from "@/lib/rec-flags";

// Personalization switch + reset (plan R-04). Behind `batch_events` (404 when off).
// enabled:false  -> new behaviour events are no longer recorded for this user.
// reset:true     -> stamps resetAt and deletes the user's behaviour events and inferred profile.
async function gate(req: NextRequest) {
  if (!(await isRecFlagEnabled("batch_events"))) return { res: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const user = await getAuthUser(req).catch(() => null);
  if (!user) return { res: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  return { user };
}

export async function GET(req: NextRequest) {
  const g = await gate(req); if (!g.user) return g.res!;
  const r = await prisma.$queryRaw<{ personalizationEnabled: boolean; resetAt: Date | null }[]>`
    SELECT "personalizationEnabled", "resetAt" FROM "UserRecPrefs" WHERE "userId" = ${g.user.id}`;
  return NextResponse.json({ personalizationEnabled: r[0]?.personalizationEnabled ?? true, resetAt: r[0]?.resetAt ?? null });
}

export async function PUT(req: NextRequest) {
  const g = await gate(req); if (!g.user) return g.res!;
  const rl = await rateLimit(`rec-prefs:${g.user.id}`, 10, 60_000);
  if (!rl.allowed) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const uid = g.user.id;
  if (typeof body.enabled === "boolean") {
    await prisma.$executeRaw`
      INSERT INTO "UserRecPrefs" ("userId", "personalizationEnabled") VALUES (${uid}, ${body.enabled})
      ON CONFLICT ("userId") DO UPDATE SET "personalizationEnabled" = ${body.enabled}`;
    // Off = no profile (Q9): remove the inferred profile right away.
    if (body.enabled === false) await prisma.$executeRaw`DELETE FROM "UserAffinity" WHERE "userId" = ${uid}`;
  }
  if (body.reset === true) {
    await prisma.$executeRaw`
      INSERT INTO "UserRecPrefs" ("userId", "resetAt") VALUES (${uid}, NOW())
      ON CONFLICT ("userId") DO UPDATE SET "resetAt" = NOW()`;
    await prisma.$executeRaw`DELETE FROM "UserActivityEvent" WHERE "userId" = ${uid}`;
    await prisma.$executeRaw`DELETE FROM "UserPreferenceOverride" WHERE "userId" = ${uid}`;
    await prisma.$executeRaw`DELETE FROM "UserAffinity" WHERE "userId" = ${uid}`;
  }
  const r = await prisma.$queryRaw<{ personalizationEnabled: boolean; resetAt: Date | null }[]>`
    SELECT "personalizationEnabled", "resetAt" FROM "UserRecPrefs" WHERE "userId" = ${uid}`;
  return NextResponse.json({ personalizationEnabled: r[0]?.personalizationEnabled ?? true, resetAt: r[0]?.resetAt ?? null });
}
