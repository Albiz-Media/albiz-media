import { NextRequest } from "next/server";
import { requireAdmin, requireAdminSession } from "@/app/lib/auth-guards";
import { createPost, deletePost, listPosts, updatePost } from "@/lib/posts-handlers";

// The admin's news desk: the same post logic as the website's /api/posts, with admin powers on
// (list every post in every status, edit or delete anyone's post). Moved here from /api/posts.
const ADMIN = { admin: true };

export async function GET(request: NextRequest) {
  const guard = await requireAdminSession(request);
  if (guard.error) return guard.error;
  return listPosts(request, ADMIN);
}

export async function POST(request: NextRequest) {
  const guard = await requireAdminSession(request);
  if (guard.error) return guard.error;
  return createPost(request);
}

export async function PUT(request: NextRequest) {
  const guard = await requireAdminSession(request);
  if (guard.error) return guard.error;
  return updatePost(request, ADMIN);
}

export async function DELETE(request: NextRequest) {
  const guard = await requireAdminSession(request);
  if (guard.error) return guard.error;
  return deletePost(request, ADMIN);
}
