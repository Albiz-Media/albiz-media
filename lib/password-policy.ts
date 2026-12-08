/**
 * The one rule for NEW passwords, used by the screens and the server.
 * Sign-in does not use it, so older, shorter passwords keep working.
 *
 * Safe to import in the browser. The breach check is server-only:
 * lib/password-breach.ts.
 */

export const MIN_PASSWORD_LENGTH = 8;
export const PASSWORD_HINT = `At least ${MIN_PASSWORD_LENGTH} characters`;
export const COMMON_PASSWORD_MESSAGE = "That password is too common. Please choose another.";

const COMMON = new Set([
  "password", "password1", "password12", "password123", "passw0rd", "p@ssw0rd",
  "12345678", "123456789", "1234567890", "87654321", "11111111", "00000000",
  "qwerty123", "qwertyuiop", "1q2w3e4r", "1qaz2wsx", "abc12345", "abcd1234",
  "iloveyou", "sunshine", "princess", "football", "baseball", "superman",
  "trustno1", "welcome1", "welcome123", "letmein1", "admin123", "changeme",
]);

/** Returns what is wrong with the password, or null if it is acceptable. */
export function checkPassword(password: unknown): string | null {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  }
  return COMMON.has(password.toLowerCase()) ? COMMON_PASSWORD_MESSAGE : null;
}
