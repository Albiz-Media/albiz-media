import { NextResponse } from "next/server";
import type { ApiError } from "./errors";

// Mobile responses carry personal data, so nothing may store them by default.
const NO_STORE = { "Cache-Control": "no-store" };

/** Success: `{ data }`, or `{ data, meta }` for lists. */
export function ok<T>(
  data: T,
  options: { status?: number; meta?: Record<string, unknown>; headers?: Record<string, string> } = {},
) {
  return NextResponse.json(options.meta ? { data, meta: options.meta } : { data }, {
    status: options.status ?? 200,
    headers: { ...NO_STORE, ...options.headers },
  });
}

/** Failure: `{ error: { code, message, fields?, requestId } }`. */
export function fail(error: ApiError, requestId: string) {
  return NextResponse.json(
    {
      error: {
        code: error.code,
        message: error.message,
        ...(error.fields ? { fields: error.fields } : {}),
        requestId,
      },
    },
    { status: error.status, headers: { ...NO_STORE, ...error.headers } },
  );
}
