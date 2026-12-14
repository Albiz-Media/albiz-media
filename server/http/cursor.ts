import { createHmac, timingSafeEqual } from "crypto";
import { ApiError } from "./errors";

/**
 * Keyset page markers ("cursors") for lists ordered newest first: the next page starts after
 * (time, id) of the last item. Signed, so a client cannot craft one, and opaque to the app.
 */

function secret(): string {
  return process.env.MOBILE_AUTH_SECRET || "development-cursor-secret";
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url").slice(0, 16);
}

export type Keyset = { at: Date; id: number };

export function encodeCursor(position: Keyset): string {
  const payload = Buffer.from(JSON.stringify({ t: position.at.toISOString(), i: position.id })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

/** The position in [cursor], or null for the first page. A bad cursor is a client error. */
export function decodeCursor(cursor: string | null | undefined): Keyset | null {
  if (!cursor) return null;
  const [payload, mac] = cursor.split(".");
  const expected = payload ? sign(payload) : "";
  const ok = !!payload && !!mac && mac.length === expected.length && timingSafeEqual(Buffer.from(mac), Buffer.from(expected));
  if (!ok) throw new ApiError("VALIDATION_FAILED", "This list link is not valid. Please refresh.");
  const value = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  const at = new Date(value.t);
  if (Number.isNaN(at.getTime()) || !Number.isSafeInteger(value.i)) {
    throw new ApiError("VALIDATION_FAILED", "This list link is not valid. Please refresh.");
  }
  return { at, id: value.i };
}

/** Prisma filter for "after this position" on (createdAt desc, id desc). */
export function afterKeyset(position: Keyset | null) {
  if (!position) return {};
  return { OR: [{ createdAt: { lt: position.at } }, { createdAt: position.at, id: { lt: position.id } }] };
}
