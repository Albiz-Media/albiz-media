/**
 * Some emails carry a secret: a verification, reset or invite link, or a sign-in
 * code. When one has to be queued for a retry, its body is encrypted so that
 * reading the database does not reveal it.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

const SECRET_TEMPLATES = new Set(["verify-email", "reset-password", "invite", "2fa-code"]);
const PREFIX = "enc:v1:";

function key(): Buffer | null {
  const secret = process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET;
  return secret ? createHash("sha256").update(`queued-email:${secret}`).digest() : null;
}

export function sealEmailHtml(html: string, templateKey: string): string {
  const k = key();
  // Without a configured secret, deliver as before rather than lose the email
  if (!k || !SECRET_TEMPLATES.has(templateKey)) return html;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", k, iv);
  const body = Buffer.concat([cipher.update(html, "utf8"), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

/** Returns the readable body. Emails queued before encryption pass through unchanged. */
export function openEmailHtml(stored: string): string {
  if (!stored.startsWith(PREFIX)) return stored;
  const k = key();
  if (!k) throw new Error("Cannot read queued email: NEXTAUTH_SECRET is not configured");
  const data = Buffer.from(stored.slice(PREFIX.length), "base64");
  const decipher = createDecipheriv("aes-256-gcm", k, data.subarray(0, 12));
  decipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString("utf8");
}
