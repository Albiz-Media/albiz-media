import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser, unauthorized } from "@/app/lib/auth";

/** The signed-in member's current role, and whether their Circle request is still waiting. */
export async function GET(request: NextRequest) {
  const user = await getAuthUser(request);
  if (!user) return unauthorized();

  const waiting = await prisma.circleUpgradeRequest.findFirst({
    where: { userId: user.id, status: "PENDING" },
    select: { id: true },
  });
  return NextResponse.json({ role: user.role, pending: !!waiting });
}
