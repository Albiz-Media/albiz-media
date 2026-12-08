/**
 * Who may read or delete a stored file through the /api/blob routes:
 * admins any file, everyone else only files in their own upload folder.
 */
export function canAccessBlob(user: { id: number; role: string }, blobName: string): boolean {
  if (user.role === "ADMIN") return true;
  // "users/5/../6/x" starts with "users/5/" but can resolve to another folder.
  if (blobName.split(/[/\\]/).some((part) => part === "." || part === "..")) return false;
  return blobName.startsWith(`users/${user.id}/`);
}
