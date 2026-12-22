import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { RemoveDeviceRequestSchema, WebDeviceRequestSchema } from "@/server/schemas/device";
import { registerDevice, removeDevice } from "@/server/services/push-devices";

// Browsers and the Capacitor app register their push token here. The phone app
// (Flutter) uses /api/mobile/v1/me/device, which saves the same fields.

export async function POST(request: NextRequest) {
  const authUser = await getAuthUser(request);
  if (!authUser) return unauthorized();

  const parsed = WebDeviceRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid token" }, { status: 400 });

  try {
    await registerDevice({ userId: authUser.id, sessionId: authUser.liveSessionId ?? null, ...parsed.data });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[push] device registration failed:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  const authUser = await getAuthUser(request);
  if (!authUser) return unauthorized();
  const tokens = await prisma.pushToken.findMany({
    where: { userId: authUser.id },
    select: { id: true, token: true, platform: true, createdAt: true, lastSeenAt: true },
  });
  return NextResponse.json({ count: tokens.length, tokens });
}

// With a token or installation id: that device. With neither: every device of the user
// (what the Settings switch did before).
export async function DELETE(request: NextRequest) {
  const authUser = await getAuthUser(request);
  if (!authUser) return unauthorized();

  try {
    const parsed = RemoveDeviceRequestSchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    const { token, installationId } = parsed.data;
    if (token || installationId) {
      await removeDevice({ userId: authUser.id, sessionId: null, token, installationId });
    } else {
      await prisma.pushToken.deleteMany({ where: { userId: authUser.id } });
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[push] device removal failed:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
