/**
 * Password reset codes are stored only as a hash, so reading the database does
 * not give anyone a usable link. The emailed link still carries the raw code.
 */

import { createHash } from "crypto";

export const HASH_PREFIX = "sha256:";

export function hashResetToken(token: string): string {
  return HASH_PREFIX + createHash("sha256").update(token).digest("hex");
}
