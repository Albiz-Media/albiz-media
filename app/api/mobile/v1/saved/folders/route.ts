import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { limit } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { readJson } from "@/server/http/validate";
import { CreateFolderRequestSchema } from "@/server/schemas/content";
import { createFolder, listFolders } from "@/server/services/saved";

// Quick Save first, then the person's folders.
export const GET = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  return ok(await listFolders(userId));
});

export const POST = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  await limit(`save-folder:${userId}`, 20, 60_000);
  const { name } = await readJson(request, CreateFolderRequestSchema);
  return ok(await createFolder(userId, name), { status: 201 });
});
