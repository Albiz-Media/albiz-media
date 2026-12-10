import type { z, ZodError } from "zod";
import { ApiError } from "./errors";

const MAX_BODY_LENGTH = 64 * 1024;

/** One message per field, keyed like `address.city`. */
export function fieldErrors(error: ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "body";
    fields[key] ??= issue.message;
  }
  return fields;
}

/** Reads a JSON body and checks it against the schema of the endpoint. */
export async function readJson<S extends z.ZodType>(request: Request, schema: S): Promise<z.infer<S>> {
  const text = await request.text();
  if (text.length > MAX_BODY_LENGTH) {
    throw new ApiError("VALIDATION_FAILED", "The request is too large.");
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new ApiError("VALIDATION_FAILED", "The request body must be valid JSON.");
  }

  const result = schema.safeParse(body);
  if (!result.success) {
    throw new ApiError("VALIDATION_FAILED", "Some fields are missing or not valid.", {
      fields: fieldErrors(result.error),
    });
  }
  return result.data;
}
