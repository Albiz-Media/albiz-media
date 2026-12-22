import { NextRequest, NextResponse } from "next/server";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { canDeleteSelf, scheduleDeletion } from "@/server/services/account-deletion";
import { realEmail } from "@/server/services/accounts";
import { confirmIdentity } from "@/server/services/identity";

/** What the delete dialog needs: how to confirm, and whether deleting is allowed. */
export async function GET(request: NextRequest) {
  const authUser = await getAuthUser(request);
  if (!authUser) return unauthorized();
  const user = await prisma.user.findUniqueOrThrow({ where: { id: authUser.id } });
  return NextResponse.json({
    hasPassword: user.password !== "",
    email: realEmail(user),
    canDelete: canDeleteSelf(user.role),
  });
}

/** Hides the account now and erases it after 30 days. Signing in cancels it. */
export async function DELETE(request: NextRequest) {
  const authUser = await getAuthUser(request);
  if (!authUser) return unauthorized();

  const limit = await rateLimit(`account-delete:${authUser.id}`, 5, 15 * 60_000);
  if (!limit.allowed) {
    return NextResponse.json(limit.error, {
      status: 429,
      headers: { "Retry-After": String(Math.ceil((limit.resetAt - Date.now()) / 1000)) },
    });
  }

  const body = await request.json().catch(() => ({}));
  const user = await prisma.user.findUniqueOrThrow({ where: { id: authUser.id } });
  if (!canDeleteSelf(user.role)) {
    return NextResponse.json(
      { error: "Admin, editor and uploader accounts cannot be deleted here. Ask an admin to change the role first." },
      { status: 403 },
    );
  }
  if (!(await confirmIdentity(user, { password: body.password, code: body.code }))) {
    return NextResponse.json({ error: user.password ? "Incorrect password" : "Invalid or expired code" }, { status: 401 });
  }

  const result = await scheduleDeletion(user.id);
  if (result.status !== "scheduled") return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  return NextResponse.json({ success: true, deletionAt: result.deletionAt.toISOString() });
}
