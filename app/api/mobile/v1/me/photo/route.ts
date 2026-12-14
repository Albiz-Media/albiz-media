import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { ApiError } from "@/server/http/errors";
import { mobileRoute } from "@/server/http/handler";
import { limit } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { removePhoto, setPhoto } from "@/server/services/profile-edit";

// PUT a new photo (multipart, field "file"); DELETE removes it.
export const PUT = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  await limit(`upload-photo:${userId}`, 20, 60 * 60_000);
  let file: FormDataEntryValue | null = null;
  try {
    file = (await request.formData()).get("file");
  } catch {
    file = null;
  }
  if (!(file instanceof File)) throw new ApiError("VALIDATION_FAILED", "Send the picture as the field 'file'.", { fields: { file: "Pick a picture." } });
  return ok({ url: await setPhoto(userId, "avatar", file) });
});

export const DELETE = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  await removePhoto(userId, "avatar");
  return ok({ url: null });
});
