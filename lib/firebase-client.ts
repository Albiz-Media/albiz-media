import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, OAuthProvider, type Auth } from "firebase/auth";
import { getMessaging, type Messaging } from "firebase/messaging";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

const CORE_REQUIRED_CONFIG_KEYS = [
  "apiKey",
  "authDomain",
  "projectId",
  "appId",
] as const;

const MESSAGING_REQUIRED_CONFIG_KEYS = [
  ...CORE_REQUIRED_CONFIG_KEYS,
  "messagingSenderId",
] as const;

function getMissingConfig(
  keys: readonly (keyof typeof firebaseConfig)[],
  config: Partial<typeof firebaseConfig> = firebaseConfig,
) {
  return keys.filter((key) => !config[key]);
}

let app: FirebaseApp;
let authInstance: Auth;
let messagingInstance: Messaging | null = null;
let missingMessagingConfigWarned = false;

export function getFirebaseApp(): FirebaseApp {
  if (!app) {
    const existingApp = getApps().find((candidate) => candidate.name === "[DEFAULT]");
    if (existingApp) {
      const missing = getMissingConfig(CORE_REQUIRED_CONFIG_KEYS, existingApp.options);
      if (missing.length > 0) {
        throw new Error(`Firebase is not configured. Missing: ${missing.join(", ")}.`);
      }
      app = existingApp;
      return app;
    }

    const missing = getMissingConfig(CORE_REQUIRED_CONFIG_KEYS);
    if (missing.length > 0) {
      throw new Error(`Firebase is not configured. Missing: ${missing.join(", ")}.`);
    }

    app = initializeApp(firebaseConfig);
  }
  return app;
}

export function getFirebaseAuth(): Auth {
  if (!authInstance) {
    authInstance = getAuth(getFirebaseApp());
  }
  return authInstance;
}

export function getGoogleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return provider;
}

export function getFirebaseMessaging(): Messaging | null {
  if (typeof window === "undefined") return null;
  if (messagingInstance) return messagingInstance;
  const missing = getMissingConfig(MESSAGING_REQUIRED_CONFIG_KEYS);
  if (missing.length > 0) {
    if (!missingMessagingConfigWarned) {
      console.warn(`[Firebase] Push notifications disabled. Configure: ${missing.join(", ")}.`);
      missingMessagingConfigWarned = true;
    }
    return null;
  }

  try {
    const firebaseApp = getFirebaseApp();
    const missingAppOptions = getMissingConfig(MESSAGING_REQUIRED_CONFIG_KEYS, firebaseApp.options);
    if (missingAppOptions.length > 0) {
      if (!missingMessagingConfigWarned) {
        console.warn(`[Firebase] Push notifications disabled. Firebase app is missing: ${missingAppOptions.join(", ")}.`);
        missingMessagingConfigWarned = true;
      }
      return null;
    }

    messagingInstance = getMessaging(firebaseApp);
    return messagingInstance;
  } catch (error) {
    console.warn("[Firebase] Push notifications are unavailable in this environment.", error);
    return null;
  }
}

export function getAppleProvider(): OAuthProvider {
  const provider = new OAuthProvider("apple.com");
  provider.addScope("email");
  provider.addScope("name");
  return provider;
}
