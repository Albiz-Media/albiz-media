import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { comparePassword } from "@/app/lib/auth-crypto";
import { rateLimit } from "@/lib/rate-limit";
import { clearCodes } from "@/server/auth/codes";

// Switching two-factor off needs the password, so a signed-in browser left open
// (or a stolen session) is not enough.
export async function POST(request: NextRequest) {
  const authUser = await getAuthUser(request);
  if (!authUser) return unauthorized();

  const limit = await rateLimit(`2fa-disable:${authUser.id}`, 5, 15 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(limit.error, {
      status: 429,
      headers: { "Retry-After": String(Math.ceil((limit.resetAt - Date.now()) / 1000)) },
    });
  }

  const { password } = await request.json().catch(() => ({}));
  if (typeof password !== "string" || !password) {
    return NextResponse.json({ error: "Password is required" }, { status: 400 });
  }

  const user = await prisma.user.findUnique({ where: { id: authUser.id }, select: { password: true } });
  if (!user || !(await comparePassword(password, user.password))) {
    return NextResponse.json({ error: "Incorrect password" }, { status: 401 });
  }

  await prisma.user.update({ where: { id: authUser.id }, data: { twoFactorEnabled: false } });
  await clearCodes(authUser.id);

  return NextResponse.json({ success: true });
}
