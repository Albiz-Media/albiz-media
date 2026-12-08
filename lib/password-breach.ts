/**
 * Server-side check for new passwords: the shared rule, then Have I Been Pwned.
 *
 * Only the first 5 characters of the password's SHA-1 hash are sent; the
 * matching is done here, so the password never leaves the server.
 * Set PASSWORD_BREACH_CHECK=off to skip the outside call.
 */

import { createHash } from "crypto";
import { checkPassword } from "./password-policy";

const RANGE_URL = "https://api.pwnedpasswords.com/range/";
const TIMEOUT_MS = 2000;
export const BREACHED_PASSWORD_MESSAGE =
  "That password has appeared in a data breach. Please choose another.";

async function isBreached(password: string): Promise<boolean> {
  if (process.env.PASSWORD_BREACH_CHECK === "off") return false;
  try {
    const hash = createHash("sha1").update(password).digest("hex").toUpperCase();
    const res = await fetch(RANGE_URL + hash.slice(0, 5), {
      headers: { "Add-Padding": "true" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`status ${res.status}`);

    const suffix = hash.slice(5);
    // Lines are "SUFFIX:COUNT"; padding lines have a count of 0
    return (await res.text()).split("\n").some(line => {
      const [candidate, count] = line.trim().split(":");
      return candidate === suffix && Number(count) > 0;
    });
  } catch (error) {
    // Never block someone because the outside service is unavailable
    console.warn("[password-breach] check skipped:", error instanceof Error ? error.message : error);
    return false;
  }
}

/** Returns why a new password is refused, or null if it can be used. */
export async function validateNewPassword(password: unknown): Promise<string | null> {
  const problem = checkPassword(password);
  if (problem) return problem;
  return (await isBreached(password as string)) ? BREACHED_PASSWORD_MESSAGE : null;
}
