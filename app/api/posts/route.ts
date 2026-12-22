import { NextRequest } from "next/server";
import { createPost, deletePost, listPosts, updatePost } from "@/lib/posts-handlers";

// The website's posts API. The logic lives in lib/posts-handlers.ts; this door never carries
// admin powers (list everyone's posts, edit or delete other people's posts). Those are in
// /api/admin/news.
const WEBSITE = { admin: false };

export async function GET(request: NextRequest) {
  return listPosts(request, WEBSITE);
}

export async function POST(request: NextRequest) {
  return createPost(request);
}

export async function PUT(request: NextRequest) {
  return updatePost(request, WEBSITE);
}

export async function DELETE(request: NextRequest) {
  return deletePost(request, WEBSITE);
}
