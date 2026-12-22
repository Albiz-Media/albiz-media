import { NextRequest, NextResponse } from "next/server";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { revokeSession } from "@/server/services/session-list";

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authUser = await getAuthUser(request);
  if (!authUser) return unauthorized();
  const { id } = await params;
  if (id === authUser.liveSessionId) {
    return NextResponse.json({ error: "Use Sign out for this device." }, { status: 400 });
  }
  if (!(await revokeSession(authUser.id, id))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ success: true });
}
