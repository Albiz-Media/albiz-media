import { NextRequest, NextResponse } from "next/server";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { loadArticleSections } from "@/lib/article-sections";

// The article sections, read-only, for the website's own article tools (author studio, editor).
// Changing sections is admin work and lives in /api/admin/sections.
export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();
  if (user.role !== "ADMIN" && user.role !== "AUTHOR" && user.role !== "EDITOR" && user.role !== "CIRCLE") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    return NextResponse.json({ sections: await loadArticleSections() });
  } catch (err) {
    console.error("[sections GET]", err);
    return NextResponse.json({ error: "Failed to load sections" }, { status: 500 });
  }
}
