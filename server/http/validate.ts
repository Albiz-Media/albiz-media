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

/** Reads the query string and checks it against the schema of the endpoint. */
export function readQuery<S extends z.ZodType>(request: Request, schema: S): z.infer<S> {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const result = schema.safeParse(params);
  if (!result.success) {
    throw new ApiError("VALIDATION_FAILED", "Some parameters are missing or not valid.", { fields: fieldErrors(result.error) });
  }
  return result.data;
}

/** A positive whole number from the path, or NOT_FOUND (a bad id names nothing). */
export function idParam(value: string, what = "This"): number {
  const id = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(id) || id <= 0) {
    throw new ApiError("NOT_FOUND", `${what} isn't here any more.`);
  }
  return id;
}
