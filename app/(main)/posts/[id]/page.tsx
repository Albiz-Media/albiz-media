import { redirect, notFound } from "next/navigation";

// Notification and share links point at /posts/{id}; the post view lives on the home page.
export default async function PostPermalink({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  redirect(`/?open=${id}`);
}
