"use client";

import { finishFirebaseSignIn, type SocialSignInResult } from "./firebase-signin";
import { signInWithPopup } from "firebase/auth";
import { getFirebaseAuth, getGoogleProvider } from "./firebase-client";
import { Capacitor } from "@capacitor/core";
import { FirebaseAuthentication } from "@capacitor-firebase/authentication";

export type GoogleSignInResult = SocialSignInResult;

/**
 * Handle Google Sign-In natively on iOS/Android if running under Capacitor,
 * falling back to the standard web Firebase popup flow otherwise.
 */
export async function signInWithGoogle(callbackUrl: string = "/"): Promise<GoogleSignInResult> {
  try {
    let idToken: string;

    if (Capacitor.isNativePlatform()) {
      // Native (iOS/Android) Google Sign-In using the Capacitor Firebase plugin.
      // signInWithGoogle() signs the user into the native Firebase SDK (skipNativeAuth: false),
      // but result.credential.idToken is the *Google* OAuth token. Our backend verifies a
      // *Firebase* ID token, so read it back from the now-signed-in Firebase user.
      await FirebaseAuthentication.signInWithGoogle();
      const { token } = await FirebaseAuthentication.getIdToken();
      if (!token) {
        throw new Error("No Firebase ID token returned from native Google Sign-In");
      }
      idToken = token;
    } else {
      // Web Google Sign-In using standard Firebase Auth
      const auth = getFirebaseAuth();
      const result = await signInWithPopup(auth, getGoogleProvider());
      idToken = await result.user.getIdToken();
    }

    return await finishFirebaseSignIn(idToken, callbackUrl);
  } catch (err: any) {
    const code = err?.code as string | undefined;
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
      console.warn("[google-signin] popup cancelled, code:", code, err);
      return { ok: false, error: "Sign-in cancelled" };
    }
    if (code === "auth/popup-blocked") {
      return { ok: false, error: "Popup blocked — allow popups and try again" };
    }
    if (code === "auth/network-request-failed") {
      return { ok: false, error: "Network error — try again" };
    }
    if (code === "auth/unauthorized-domain") {
      return { ok: false, error: "Domain not authorized. If testing on mobile, add your local IP to Firebase Authorized Domains." };
    }
    console.error("[google-signin] error:", err);
    return { ok: false, error: err?.message || "Sign in failed" };
  }
}
