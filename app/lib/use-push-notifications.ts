"use client";

import { useEffect, useState, useCallback } from "react";
import { getToken } from "firebase/messaging";
import { explainPushClientError } from "@/app/lib/push/classify-client-error";
import { isStaleSubscriptionError, subscriptionMatchesVapid } from "@/app/lib/push/vapid";
import { getFirebaseMessaging } from "@/lib/firebase-client";
import { Capacitor } from "@capacitor/core";
import { FirebaseMessaging } from "@capacitor-firebase/messaging";
import { useRouter } from "next/navigation";

// A random id this browser or install keeps. The server uses it to replace an old
// token when Firebase issues a new one, and to remove the token on logout.
const INSTALLATION_KEY = "albiz-installation-id";

function getInstallationId(): string | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    let id = localStorage.getItem(INSTALLATION_KEY);
    if (!id || !/^[A-Za-z0-9._-]{8,64}$/.test(id)) {
      id = crypto.randomUUID();
      localStorage.setItem(INSTALLATION_KEY, id);
    }
    return id;
  } catch {
    return undefined; // storage blocked: the server still ties the token to the sign-in
  }
}

function registerWithServer(token: string) {
  return fetch("/api/user/device", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token,
      platform: Capacitor.getPlatform(),
      installationId: getInstallationId(),
    }),
  });
}

/**
 * Tells the push service worker who is signed in (a number) or that nobody is (null), so it
 * only shows pushes meant for this person. Web only; an app install has no such worker.
 */
export function tellPushWorker(userId: number | null): void {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator) || Capacitor.isNativePlatform()) return;
  navigator.serviceWorker.ready
    .then((reg) => reg.active?.postMessage(userId ? { type: "SESSION", userId } : { type: "SIGN_OUT" }))
    .catch(() => {});
}

/** Stops pushes to this browser or install. Call it before signing out. */
export async function unregisterPushDevice(): Promise<void> {
  tellPushWorker(null);
  const installationId = getInstallationId();
  if (!installationId) return;
  try {
    await fetch("/api/user/device", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ installationId }),
    });
  } catch {
    // Offline: the server also removes this sign-in's tokens when it ends.
  }
}

// Module-level guard: ensures only ONE set of native listeners exists across
// all hook instances (PushNotificationsSetup, PushPromptBanner, Settings).
let nativeListenersOwner: symbol | null = null;

// The page can ask more than once at the same time (React effects, the Enable button).
// One flow at a time, so the same token is not registered twice.
let registering: Promise<void> | null = null;

async function acquireAndRegisterToken(): Promise<void> {
  try {
    let token: string | undefined = undefined;

    if (Capacitor.isNativePlatform()) {
      const result = await FirebaseMessaging.getToken();
      token = result.token;
    } else {
      const messaging = getFirebaseMessaging();
      if (!messaging) return;

      // Skip silently when VAPID key is absent — avoids a doomed FCM fetch
      // that would throw TypeError: Failed to fetch and pollute the console.
      const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;
      if (!vapidKey) return;

      if (!("serviceWorker" in navigator)) return;

      const swReg = await navigator.serviceWorker.register("/api/push-sw", { scope: "/" });
      await navigator.serviceWorker.ready;
      const existing = await swReg.pushManager.getSubscription().catch(() => null);
      if (existing && !subscriptionMatchesVapid(existing, vapidKey)) await existing.unsubscribe();

      const options = { vapidKey, serviceWorkerRegistration: swReg };
      try {
        token = await getToken(messaging, options);
      } catch (error) {
        if (!isStaleSubscriptionError(error)) throw error;
        // The key changed under a live subscription: drop it and subscribe again, once.
        await (await swReg.pushManager.getSubscription())?.unsubscribe();
        token = await getToken(messaging, options);
      }
    }

    if (token) {
      const res = await registerWithServer(token);
      // 401 means user is not signed in — silently skip; not an error
      if (!res.ok && res.status !== 401) {
        console.warn("[PushNotifications] Device registration failed:", res.status);
      }
    }
  } catch (err) {
    // Push notifications unavailable (offline, blocked, misconfigured Firebase)
    // — not a fatal error, just log at debug level.
    if (process.env.NODE_ENV === "development") {
      console.warn("[PushNotifications] Token registration skipped:", explainPushClientError(err));
    }
  }
}

export function usePushNotifications(enabled = true, userId?: number) {
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [isRegistering, setIsRegistering] = useState(false);
  const [isAvailable, setIsAvailable] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      // Native Firebase configuration is supplied by the platform projects.
      setIsAvailable(true);
      return;
    }

    // Web push needs both a valid Firebase app and its Web Push certificate.
    setIsAvailable(Boolean(
      process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY && getFirebaseMessaging()
    ));
  }, []);

  useEffect(() => {
    if (!enabled) return;
    if (typeof window !== "undefined" && localStorage.getItem("pushDisabled") === "true") {
      setPermission("default");
      return;
    }

    if (Capacitor.isNativePlatform()) {
      FirebaseMessaging.checkPermissions().then((result) => {
        if (result.receive === "granted") setPermission("granted");
        else if (result.receive === "denied") setPermission("denied");
        else setPermission("default");
      }).catch(() => {});
    } else if (typeof window !== "undefined" && "Notification" in window) {
      setPermission(Notification.permission);
    }
  }, [enabled]);

  // Keep the worker told who is signed in, as soon as the worker exists and after any change.
  useEffect(() => {
    if (enabled && userId && userId > 0) tellPushWorker(userId);
  }, [enabled, userId]);

  const registerToken = useCallback((): Promise<void> => {
    registering ??= acquireAndRegisterToken().finally(() => {
      registering = null;
    });
    return registering;
  }, []);

  const requestAndRegister = useCallback(async () => {
    if (!isAvailable) return;
    setIsRegistering(true);
    if (typeof window !== "undefined") localStorage.removeItem("pushDisabled");
    try {
      if (Capacitor.isNativePlatform()) {
        const { receive } = await FirebaseMessaging.requestPermissions();
        if (receive === "granted") {
          setPermission("granted");
          await registerToken();
        } else {
          setPermission("denied");
        }
      } else if (typeof window !== "undefined" && "Notification" in window) {
        const perm = await Notification.requestPermission();
        setPermission(perm);
        if (perm === "granted") {
          await registerToken();
        }
      }
    } catch (err) {
      console.error("Permission request failed", err);
    } finally {
      setIsRegistering(false);
    }
  }, [isAvailable, registerToken]);

  const disable = useCallback(async () => {
    try {
      let currentToken: string | null = null;
      if (Capacitor.isNativePlatform()) {
        const result = await FirebaseMessaging.getToken().catch(() => null);
        currentToken = result?.token || null;
      } else {
        const messaging = getFirebaseMessaging();
        if (messaging) {
          const swReg = await navigator.serviceWorker.getRegistration("/api/push-sw");
          if (swReg) {
            currentToken = await getToken(messaging, {
              vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
              serviceWorkerRegistration: swReg,
            }).catch(() => null);
          }
        }
      }
      
      const delRes = await fetch("/api/user/device", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(currentToken ? { token: currentToken } : {}),
      });
      if (!delRes.ok && delRes.status !== 401) {
        console.warn("[PushNotifications] Device deregistration failed:", delRes.status);
      }
      if (typeof window !== "undefined") localStorage.setItem("pushDisabled", "true");
      setPermission("default");
    } catch {}
  }, []);

  useEffect(() => {
    if (!enabled) return;
    if (typeof window !== "undefined" && localStorage.getItem("pushDisabled") === "true") return;

    if (Capacitor.isNativePlatform()) {
      FirebaseMessaging.checkPermissions().then((result) => {
        if (result.receive === "granted") registerToken().catch(() => {});
      });
    } else if (typeof window !== "undefined" && "Notification" in window) {
      if (Notification.permission === "granted") registerToken().catch(() => {});
    }
  }, [enabled, registerToken]);

  // Native: handle notification tap (deep-link) and token refresh.
  // Uses module-level guard so only one set of listeners exists globally,
  // even when multiple components call this hook simultaneously.
  useEffect(() => {
    if (!enabled || !Capacitor.isNativePlatform() || nativeListenersOwner) return;
    const id = Symbol();
    nativeListenersOwner = id;

    const listeners: Promise<{ remove: () => void }>[] = [];

    // When user taps a notification, navigate to the URL in the payload
    listeners.push(
      FirebaseMessaging.addListener("notificationActionPerformed", (event) => {
        const data = (event.notification?.data ?? {}) as Record<string, string>;
        const url = data.url;
        if (url && typeof url === "string") {
          if (url.startsWith("http")) {
            // Absolute URL — extract path + query + hash for in-app navigation
            try { const u = new URL(url); router.push(u.pathname + u.search + u.hash); } catch { router.push("/"); }
          } else {
            router.push(url.startsWith("/") ? url : `/${url}`);
          }
        }
      })
    );

    // When FCM token is refreshed, re-register with backend
    listeners.push(
      FirebaseMessaging.addListener("tokenReceived", (event) => {
        if (event.token) {
          registerWithServer(event.token).catch(() => {});
        }
      })
    );

    return () => {
      listeners.forEach((p) => p.then((l) => l.remove()).catch(() => {}));
      if (nativeListenersOwner === id) nativeListenersOwner = null;
    };
  }, [enabled, router]);

  // Notifications are shown by the service worker (lib/push-sw-source.ts), open page or not.

  return { permission, isRegistering, isAvailable, requestAndRegister, disable };
}
