import { NextRequest } from "next/server";
import { blobStorageService } from "@/lib/blob-storage";
import { prisma } from "@/lib/prisma";
import { reply } from "@/server/admin-auth/http";
import { loadAdminSession } from "@/server/admin-auth/session";

// PUBLIC BY NATURE: tells the admin screens where they stand. It never answers 401, it says
// "signed-out" so the page can show the sign-in form.
export async function GET(request: NextRequest) {
  const session = await loadAdminSession(request);
  // Where the public website lives, for the links that leave the admin (empty = the same host).
  const websiteUrl = (process.env.WEBSITE_URL || process.env.NEXTAUTH_URL || "").replace(/\/+$/, "");
  if (!session) return reply({ state: "signed-out", websiteUrl });

  const avatar = await prisma.user
    .findUnique({ where: { id: session.user.id }, select: { avatar: true } })
    .then((row) => (row?.avatar ? blobStorageService.resolveMediaUrl(row.avatar) ?? row.avatar : null))
    .catch(() => null);
  const { id, name, email, handle, role, twoFactorEnabled } = session.user;
  return reply({ state: "signed-in", websiteUrl, user: { id, name, email, handle, role, avatar, twoFactorEnabled } });
}
