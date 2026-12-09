import { NextRequest, NextResponse } from "next/server";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeAuditLog, extractIp } from "@/lib/audit";
import { DEFAULT_REC_CONFIG, REC_LIMITS, applyOverride, configVersionOf, resetRecConfigCache, validateOverride } from "@/lib/rec-config";

const KEY = "rec_config";

async function admin(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return { res: unauthorized() };
  if (user.role !== "ADMIN") return { res: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  return { user };
}

// GET: defaults, limits, the stored override, the effective config + its version, and the last 20 changes.
export async function GET(req: NextRequest) {
  const a = await admin(req); if (!a.user) return a.res!;
  const row = await prisma.adminSetting.findUnique({ where: { key: KEY } }).catch(() => null);
  const effective = applyOverride(row?.value);
  const history = await prisma.auditLog.findMany({
    where: { action: "ADMIN_SETTINGS_CHANGE", targetType: KEY }, orderBy: { id: "desc" }, take: 20,
    select: { id: true, actorId: true, meta: true, createdAt: true },
  }).catch(() => []);
  return NextResponse.json({ defaults: DEFAULT_REC_CONFIG, limits: REC_LIMITS, override: row?.value ?? {}, effective, configVersion: configVersionOf(effective), history });
}

// PUT { override: { group: { key: number } }, note?: string } — replaces the whole override. Strict: any bad value rejects the request.
// DELETE — clears the override (back to code defaults). Both are audit-logged with before/after.
async function save(req: NextRequest, user: { id: number }, next: Record<string, Record<string, number>> | null, note?: string) {
  const prev = await prisma.adminSetting.findUnique({ where: { key: KEY } }).catch(() => null);
  if (next === null) await prisma.adminSetting.deleteMany({ where: { key: KEY } });
  else await prisma.adminSetting.upsert({ where: { key: KEY }, create: { key: KEY, value: next as any }, update: { value: next as any } });
  resetRecConfigCache();
  await writeAuditLog({
    action: "ADMIN_SETTINGS_CHANGE", actorId: user.id, targetType: KEY, ip: extractIp(req),
    meta: { before: prev?.value ?? null, after: next, note: note?.slice(0, 500) ?? null, configVersion: configVersionOf(applyOverride(next)) },
  });
  const effective = applyOverride(next);
  return NextResponse.json({ ok: true, override: next ?? {}, effective, configVersion: configVersionOf(effective) });
}

export async function PUT(req: NextRequest) {
  const a = await admin(req); if (!a.user) return a.res!;
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
  const { clean, errors } = validateOverride(body?.override);
  if (errors.length) return NextResponse.json({ error: "Invalid override", details: errors }, { status: 400 });
  return save(req, a.user, clean, typeof body?.note === "string" ? body.note : undefined);
}

export async function DELETE(req: NextRequest) {
  const a = await admin(req); if (!a.user) return a.res!;
  return save(req, a.user, null, "reset to defaults");
}
