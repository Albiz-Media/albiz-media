import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { checkEnableCode } from "@/server/auth/two-factor";

export async function POST(request: NextRequest) {
  const authUser = await getAuthUser(request);
  if (!authUser) return unauthorized();

  const limit = await rateLimit(`2fa-confirm:${authUser.id}`, 5, 15 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(limit.error, {
      status: 429,
      headers: { 'Retry-After': String(Math.ceil((limit.resetAt - Date.now()) / 1000)) },
    });
  }

  const { code } = await request.json();
  if (!code) return NextResponse.json({ error: "Code is required" }, { status: 400 });

  if (!(await checkEnableCode(authUser.id, code))) {
    return NextResponse.json({ error: "Invalid or expired code" }, { status: 401 });
  }

  await prisma.user.update({
    where: { id: authUser.id },
    data: { twoFactorEnabled: true },
  });

  return NextResponse.json({ success: true });
}
