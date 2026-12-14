import { blobStorageService } from "@/lib/blob-storage";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/server/http/errors";
import { callWebRoute, loadWebUser, throwIfWebFailed } from "@/server/http/web-bridge";
import type { SaveFolder } from "@/server/schemas/content";

/**
 * Saving uses the website's own routes (`/api/user/saved`, `/api/user/collections`), so the rules
 * and signals stay in one place. Quick Save is a save with no folder; folders are the person's
 * collections. Moving a saved story to another folder has no website route and no side effect,
 * so it is a plain update here.
 */

async function coversOf(userId: number, collectionId: number | null): Promise<string[]> {
  const rows = await prisma.savedPost.findMany({
    where: { userId, collectionId, post: { image: { not: null } } },
    orderBy: { createdAt: "desc" },
    take: 3,
    select: { post: { select: { image: true } } },
  });
  return rows.flatMap((row) => {
    const url = blobStorageService.resolveMediaUrl(row.post.image);
    return url ? [url] : [];
  });
}

/** Quick Save first, then the person's folders, newest first. */
export async function listFolders(userId: number): Promise<SaveFolder[]> {
  const [quickCount, folders, counts] = await Promise.all([
    prisma.savedPost.count({ where: { userId, collectionId: null } }),
    prisma.userCollection.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, select: { id: true, name: true } }),
    prisma.savedPost.groupBy({ by: ["collectionId"], where: { userId, collectionId: { not: null } }, _count: { _all: true } }),
  ]);
  const countOf = new Map(counts.map((row) => [row.collectionId, row._count._all]));
  const covers = await Promise.all([coversOf(userId, null), ...folders.map((folder) => coversOf(userId, folder.id))]);
  return [
    { id: null, name: "Quick Save", count: quickCount, coverUrls: covers[0] },
    ...folders.map((folder, i) => ({ id: folder.id, name: folder.name, count: countOf.get(folder.id) ?? 0, coverUrls: covers[i + 1] })),
  ];
}

export async function createFolder(userId: number, name: string): Promise<SaveFolder> {
  const user = await loadWebUser(userId);
  const answer = await callWebRoute(user, (await import("@/app/api/user/collections/route")).POST, { method: "POST", path: "/api/user/collections", body: { name } });
  if (answer.status === 409) {
    throw new ApiError("VALIDATION_FAILED", "You already have a folder with this name.", { fields: { name: "You already have a folder with this name." } });
  }
  throwIfWebFailed(answer);
  const created = answer.json?.collection;
  if (!created?.id) throw new Error("The website did not return the new folder.");
  return { id: Number(created.id), name: String(created.name), count: 0, coverUrls: [] };
}

async function assertOwnFolder(userId: number, folderId: number): Promise<void> {
  const folder = await prisma.userCollection.findFirst({ where: { id: folderId, userId }, select: { id: true } });
  if (!folder) throw new ApiError("NOT_FOUND", "This folder isn't here any more.");
}

/** Saves a story to Quick Save (folderId null) or a folder; saving again moves it. */
export async function savePost(userId: number, postId: number, folderId: number | null): Promise<{ saved: true; folderId: number | null }> {
  if (folderId !== null) await assertOwnFolder(userId, folderId);
  const existing = await prisma.savedPost.findUnique({ where: { userId_postId: { userId, postId } }, select: { id: true, collectionId: true } });
  if (existing) {
    if (existing.collectionId !== folderId) {
      await prisma.savedPost.update({ where: { id: existing.id }, data: { collectionId: folderId } });
    }
    return { saved: true, folderId };
  }
  const user = await loadWebUser(userId);
  const answer = await callWebRoute(user, (await import("@/app/api/user/saved/route")).POST, { method: "POST", path: "/api/user/saved", body: { postId, collectionId: folderId } });
  // Saved a moment ago from another device: already done.
  if (answer.status !== 409) throwIfWebFailed(answer, { notFound: "This story isn't here any more." });
  return { saved: true, folderId };
}

export async function unsavePost(userId: number, postId: number): Promise<{ saved: false; folderId: null }> {
  const user = await loadWebUser(userId);
  const answer = await callWebRoute(user, (await import("@/app/api/user/saved/route")).DELETE, { method: "DELETE", path: "/api/user/saved", body: { postId } });
  throwIfWebFailed(answer);
  return { saved: false, folderId: null };
}
