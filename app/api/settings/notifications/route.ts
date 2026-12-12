import { NextRequest, NextResponse } from "next/server";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { EMAIL_KEYS, PUSH_KEYS, UpdateNotificationSettingsRequestSchema } from "@/server/schemas/device";
import { getNotificationSettings, updateNotificationSettings } from "@/server/services/notification-settings";

// The web Settings > Notifications tab. The phone app uses
// /api/mobile/v1/me/notification-settings; both save the same data.

export async function GET(request: NextRequest) {
  try {
    const authUser = await getAuthUser(request);
    if (!authUser) return unauthorized();

    const userId = Number(request.nextUrl.searchParams.get("userId"));
    if (!userId || authUser.id !== userId) return unauthorized();

    // Defaults fill the switches a user never saved (e.g. ones added later).
    return NextResponse.json({ notifications: await getNotificationSettings(authUser.id) });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authUser = await getAuthUser(request);
  if (!authUser) return unauthorized();
  try {
    const { userId, notifications } = await request.json();
    if (!userId || !notifications || authUser.id !== userId) {
      return NextResponse.json({ error: "Missing or invalid userId or notifications" }, { status: 400 });
    }

    // Only known on/off switches are saved; anything else is ignored.
    const update = UpdateNotificationSettingsRequestSchema.safeParse(stripUnknown(notifications));
    if (!update.success) return NextResponse.json({ error: "Invalid notification settings" }, { status: 400 });

    await updateNotificationSettings(authUser.id, update.data);
    return NextResponse.json({ success: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

function stripUnknown(input: any) {
  const only = (source: any, keys: readonly string[]) =>
    Object.fromEntries(keys.filter((key) => typeof source?.[key] === "boolean").map((key) => [key, source[key]]));
  return { push: only(input?.push, PUSH_KEYS), email: only(input?.email, EMAIL_KEYS) };
}
