import { NextRequest, NextResponse } from "next/server";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { sendAccountCode } from "@/server/services/identity";

/** Emails the code that confirms deleting or deactivating, for accounts without a password. */
export async function POST(request: NextRequest) {
  const authUser = await getAuthUser(request);
  if (!authUser) return unauthorized();
  const result = await sendAccountCode(authUser.id);
  if (!result.sent) {
    return NextResponse.json({ error: "Too many code requests. Try again later." }, {
      status: 429,
      headers: { "Retry-After": String(Math.ceil((result.resetAt - Date.now()) / 1000)) },
    });
  }
  return NextResponse.json({ sent: true });
}
