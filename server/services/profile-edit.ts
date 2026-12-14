import { blobStorageService } from "@/lib/blob-storage";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/server/http/errors";
import { callWebRoute, loadWebUser, throwIfWebFailed } from "@/server/http/web-bridge";
import { HANDLE_PATTERN } from "@/server/schemas/people";

/**
 * Editing your own profile.
 *
 * Name, headline, bio, location and website go through the website's partial update
 * (`PATCH /api/user/profile`, which also checks the website address). The website's full profile
 * save (`PUT /api/users/[handle]`) is NOT used: it replaces experience, skills, interests and
 * highlights with whatever is sent, so a partial save would erase them.
 *
 * Username and cover have no partial website route, so they are plain updates here.
 */

/**
 * Names a username can never take: every top-level page of the website, so a profile link
 * (`albizmedia.com/<username>`) never collides with a page. A test keeps it in step with the
 * real route folders.
 */
export const RESERVED_HANDLES = new Set([
  "admin", "analytics", "api", "article", "auth", "author", "authors", "circle", "components", "delete-account",
  "editor", "explore", "hashtag", "lib", "messages", "notifications", "p", "posts", "profile", "saved", "settings",
  "shorts", "stories", "uploader", "uploads", "albiz", "support", "help", "about", "terms", "privacy", "login",
  "signin", "signup", "register", "me", "you", "home", "search", "www", "mobile", "static", "public", "assets",
]);

export type HandleCheck = { available: boolean; reason: "invalid" | "reserved" | "taken" | null };

export async function handleAvailability(raw: string, userId: number): Promise<HandleCheck> {
  const handle = raw.trim().toLowerCase();
  if (!HANDLE_PATTERN.test(handle)) return { available: false, reason: "invalid" };
  if (RESERVED_HANDLES.has(handle)) return { available: false, reason: "reserved" };
  const owner = await prisma.user.findUnique({ where: { handle }, select: { id: true } });
  if (owner && owner.id !== userId) return { available: false, reason: "taken" };
  return { available: true, reason: null };
}

export type ProfileFields = { name?: string; handle?: string; title?: string; bio?: string; location?: string; website?: string };

export async function updateProfile(userId: number, fields: ProfileFields): Promise<void> {
  if (fields.handle !== undefined) {
    const check = await handleAvailability(fields.handle, userId);
    if (!check.available) {
      const message =
        check.reason === "taken" ? "This username is taken." : check.reason === "reserved" ? "This username is not available." : "Use 3 to 30 letters, numbers or _.";
      throw new ApiError("VALIDATION_FAILED", message, { fields: { handle: message } });
    }
    try {
      await prisma.user.update({ where: { id: userId }, data: { handle: fields.handle.toLowerCase() } });
    } catch (error: any) {
      // Taken a moment ago by someone else (unique index).
      if (error?.code === "P2002") throw new ApiError("VALIDATION_FAILED", "This username is taken.", { fields: { handle: "This username is taken." } });
      throw error;
    }
  }

  const rest: Record<string, string | null> = {};
  if (fields.name !== undefined) rest.name = fields.name;
  if (fields.title !== undefined) rest.title = fields.title;
  // An emptied field clears it.
  if (fields.bio !== undefined) rest.bio = fields.bio || null;
  if (fields.location !== undefined) rest.location = fields.location || null;
  if (fields.website !== undefined) rest.website = fields.website;
  if (Object.keys(rest).length === 0) return;

  const user = await loadWebUser(userId);
  const answer = await callWebRoute(user, (await import("@/app/api/user/profile/route")).PATCH, { method: "PATCH", path: "/api/user/profile", body: rest });
  if (answer.status === 400 && typeof answer.json?.error === "string" && /website/i.test(answer.json.error)) {
    throw new ApiError("VALIDATION_FAILED", answer.json.error, { fields: { website: answer.json.error } });
  }
  throwIfWebFailed(answer);
}

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

/** Uploads a profile photo or cover through the website's upload route, then uses it. */
export async function setPhoto(userId: number, kind: "avatar" | "cover", file: File): Promise<string> {
  if (!IMAGE_TYPES.has(file.type)) throw new ApiError("VALIDATION_FAILED", "Use a JPEG, PNG or WebP picture.", { fields: { file: "Use a JPEG, PNG or WebP picture." } });
  if (file.size > MAX_PHOTO_BYTES) throw new ApiError("VALIDATION_FAILED", "Use a picture under 8 MB.", { fields: { file: "Use a picture under 8 MB." } });

  const user = await loadWebUser(userId);
  const form = new FormData();
  form.set("file", file, file.name || `${kind}.jpg`);
  form.set("category", kind);
  const upload = await callWebRoute(user, (await import("@/app/api/upload/route")).POST, { method: "POST", path: "/api/upload", form });
  throwIfWebFailed(upload);
  const url: string | undefined = upload.json?.url;
  if (!url) throw new Error("The upload did not return an address.");

  if (kind === "avatar") {
    const saved = await callWebRoute(user, (await import("@/app/api/user/profile/route")).PATCH, { method: "PATCH", path: "/api/user/profile", body: { avatar: url } });
    throwIfWebFailed(saved);
  } else {
    await prisma.user.update({ where: { id: userId }, data: { coverPhoto: url } });
  }
  return blobStorageService.resolveMediaUrl(url) ?? url;
}

/** Removes the profile photo or cover (the file stays in storage, as on the website). */
export async function removePhoto(userId: number, kind: "avatar" | "cover"): Promise<void> {
  if (kind === "avatar") {
    const user = await loadWebUser(userId);
    const saved = await callWebRoute(user, (await import("@/app/api/user/profile/route")).PATCH, { method: "PATCH", path: "/api/user/profile", body: { avatar: "" } });
    throwIfWebFailed(saved);
  } else {
    await prisma.user.update({ where: { id: userId }, data: { coverPhoto: null } });
  }
}
