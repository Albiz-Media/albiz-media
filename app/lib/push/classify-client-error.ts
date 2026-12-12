/**
 * Turns the error a browser gives when it cannot subscribe to push into a sentence a
 * developer can act on. The raw messages ("Registration failed - push service error")
 * hide the cause: this one cost an afternoon when Brave had Google push switched off.
 */
export function explainPushClientError(error: unknown): string {
  const code = (error as { code?: string } | null)?.code ?? "";
  const message = error instanceof Error ? error.message : String(error);
  const name = (error as { name?: string } | null)?.name ?? "";
  const text = `${code} ${name} ${message}`;

  if (/push service error/i.test(text)) {
    return "The browser could not reach its push service. In Brave, turn on Settings → Privacy and security → \"Use Google services for push messaging\". Otherwise check the network, a VPN or an ad blocker.";
  }
  if (/permission-blocked|permission[ -]denied|NotAllowedError/i.test(text)) {
    return "Notifications are blocked for this site. Allow them in the browser's site settings, and in the operating system's notification settings for the browser.";
  }
  if (/messaging\/token-subscribe-failed|API key not valid|API_KEY_INVALID/i.test(text)) {
    return "Firebase refused the subscription. The NEXT_PUBLIC_FIREBASE_* values or the VAPID key probably belong to different Firebase projects.";
  }
  if (/unsupported-browser|not supported/i.test(text)) {
    return "This browser does not support web push.";
  }
  if (/failed to fetch|network/i.test(text)) {
    return "Could not reach Firebase. Check the network connection.";
  }
  return message;
}
