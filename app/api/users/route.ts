import { guardSignedIn } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { blobStorageService } from "@/lib/blob-storage";

export async function GET(request: NextRequest) {
  const refused = await guardSignedIn(request, "users-list", 120, "ADMIN");
  if (refused) return refused;

  // Only the columns returned below are read; never the password or tokens
  const users = await prisma.user.findMany({
    orderBy: { id: "asc" },
    select: {
      id: true, name: true, handle: true, title: true, avatar: true, verified: true,
      isPremium: true, hasStory: true, role: true, bio: true, location: true,
      website: true, coverPhoto: true, joinedDate: true, followers: true, followingCount: true,
    },
  });

  // Transform to match frontend shape (exclude password)
  const transformed = users.map(u => {
    const avatarUrl = blobStorageService.resolveMediaUrl(u.avatar);
    const coverPhotoUrl = blobStorageService.resolveMediaUrl(u.coverPhoto);

    return {
      id: u.id,
      name: u.name,
      handle: u.handle,
      title: u.title,
      avatar: avatarUrl,
      verified: u.verified,
      isPremium: u.isPremium,
      hasStory: u.hasStory,
      role: u.role,
      bio: u.bio,
      location: u.location,
      website: u.website,
      coverPhoto: coverPhotoUrl,
      joinedDate: u.joinedDate,
      followers: u.followers,
      followingCount: u.followingCount,
    };
  });

  return NextResponse.json(transformed);
}
