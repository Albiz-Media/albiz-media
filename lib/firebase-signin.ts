"use client";

import { signIn as nextAuthSignIn } from "next-auth/react";

export type SocialSignInResult = {
  ok: boolean;
  showOnboard?: boolean;
  error?: string;
  /** Set when the account needs the emailed two-factor code to finish. */
  twoFactor?: { idToken: string; email: string };
};

const ERRORS: Record<string, string> = {
  "2fa_invalid": "Invalid or expired code",
  "2fa_send_limit": "Too many code requests. Try again later.",
};

/** The address in a Firebase ID token, for display only. */
function emailFromToken(idToken: string): string {
  try {
    const payload = idToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload)).email ?? "your email";
  } catch {
    return "your email";
  }
}

/** Turns a Firebase ID token into an app session. Used by Google and Apple. */
export async function finishFirebaseSignIn(
  idToken: string,
  callbackUrl: string = "/",
  twoFactorCode?: string,
): Promise<SocialSignInResult> {
  const res = await nextAuthSignIn("firebase", {
    idToken,
    ...(twoFactorCode ? { twoFactorCode } : {}),
    redirect: false,
    callbackUrl,
  });

  if (res?.code === "2fa_required") {
    return { ok: false, twoFactor: { idToken, email: emailFromToken(idToken) } };
  }
  // A refused sign-in still comes back with ok: true, so check error too
  if (!res?.ok || res.error) {
    return { ok: false, error: ERRORS[res?.code ?? ""] ?? "Sign in failed — try again" };
  }

  // Check if the user needs onboarding (no interests saved yet)
  let showOnboard = false;
  try {
    const sessionRes = await fetch("/api/auth/session");
    const session = await sessionRes.json();
    const userId = session?.user?.id;
    if (userId) {
      const interestsRes = await fetch(`/api/interests?userId=${userId}`);
      const interests = await interestsRes.json();
      const list = Array.isArray(interests) ? interests : interests?.interests;
      showOnboard = !list || list.length === 0;
    }
  } catch {
    // don't block sign-in if this check fails
  }

  return { ok: true, showOnboard };
}
