import { cookies } from "next/headers";

// A one-time message for the next page the browser shows.

export const NOTICE_COOKIE = "albiz_notice";

/** Signing in just cancelled a waiting deletion. */
export async function noteDeletionCancelled(): Promise<void> {
  try {
    (await cookies()).set(NOTICE_COOKIE, "deletion-cancelled", { maxAge: 300, path: "/", sameSite: "lax" });
  } catch (error) {
    console.error("[notice] could not set the cookie:", error); // sign-in still works
  }
}
