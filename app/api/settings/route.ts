import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { blobStorageService } from "@/lib/blob-storage";
import { getAuthUser, unauthorized } from "@/app/lib/auth";

export async function GET(request: NextRequest) {
  const authUser = await getAuthUser(request);
  if (!authUser) return unauthorized();

  const [language, user] = await Promise.all([
    prisma.languageRegionSetting.findMany({ orderBy: { id: "asc" } }),
    prisma.user.findUnique({
      where: { id: authUser.id },
      select: { email: true, handle: true, name: true, title: true, avatar: true, gender: true, birthYear: true },
    }),
  ]);

  const account = user
    ? [
        { label: "Email", value: user.email },
        { label: "Username", value: user.handle },
        { label: "Name", value: user.name },
      ]
    : [];

  return NextResponse.json({
    account,
    language,
    user: user
      ? { name: user.name, handle: user.handle, title: user.title, avatar: blobStorageService.resolveMediaUrl(user.avatar) }
      : null,
    demographics: user
      ? { gender: user.gender ?? null, birthYear: user.birthYear ?? null }
      : null,
  });
}
