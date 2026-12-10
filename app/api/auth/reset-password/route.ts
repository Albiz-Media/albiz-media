import { hashResetToken, HASH_PREFIX } from "@/lib/reset-token";
import { validateNewPassword } from "@/lib/password-breach";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/app/lib/auth-crypto";
import { writeAuditLog, extractIp } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { endAllSessions } from "@/server/auth/sessions";

export async function POST(request: NextRequest) {
  const ip = extractIp(request) ?? "unknown";
  const ipLimit = await rateLimit(`reset-password:ip:${ip}`, 5, 15 * 60_000);
  if (!ipLimit.allowed) {
    return NextResponse.json({ error: "Too many attempts. Try again later." }, {
      status: 429,
      headers: { "Retry-After": String(Math.ceil((ipLimit.resetAt - Date.now()) / 1000)) },
    });
  }

  const { token, password } = await request.json();

  // Must be text: an object here would be read by the database as a search condition
  if (typeof token !== "string" || !token || !password) {
    return NextResponse.json({ error: "Token and password are required" }, { status: 400 });
  }

  let user = await prisma.user.findFirst({ where: { resetPasswordToken: hashResetToken(token) } });

  // Links emailed before hashing was added are stored as-is; they expire within
  // an hour of deployment, after which this fallback can be removed. A stored
  // hash is never accepted as a code.
  if (!user && !token.startsWith(HASH_PREFIX)) {
    user = await prisma.user.findFirst({ where: { resetPasswordToken: token } });
  }

  if (!user) {
    return NextResponse.json({ error: "Invalid or expired reset link" }, { status: 400 });
  }

  if (user.resetPasswordTokenExpiry && user.resetPasswordTokenExpiry < new Date()) {
    return NextResponse.json({ error: "Reset link has expired" }, { status: 400 });
  }

  const passwordProblem = await validateNewPassword(password);
  if (passwordProblem) {
    return NextResponse.json({ error: passwordProblem }, { status: 400 });
  }

  const hashed = await hashPassword(password);

  // Atomically update password + increment sessionVersion to invalidate all existing JWTs
  await prisma.user.update({
    where: { id: user.id },
    data: {
      password: hashed,
      resetPasswordToken: null,
      resetPasswordTokenExpiry: null,
      sessionVersion: { increment: 1 },
    },
  });

  await endAllSessions(user.id, "PASSWORD_RESET");

  writeAuditLog({ action: "AUTH_PASSWORD_CHANGE", actorId: user.id, targetId: user.id, targetType: "user", meta: { via: "reset_token" } });

  return NextResponse.json({ success: true });
}
