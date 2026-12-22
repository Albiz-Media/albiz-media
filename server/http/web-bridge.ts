import { AsyncLocalStorage } from "node:async_hooks";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { ApiError } from "./errors";

/**
 * Lets a mobile route reuse a website route handler, so every rule and side effect (rate limits,
 * notifications, push, counters, ranking signals) lives in ONE place and the app and the website
 * can never drift apart.
 *
 * The mobile route checks the bearer token first (`requireMobileUser`), then calls the website
 * handler inside `asWebUser`. While that call runs, `getAuthUser` (app/lib/auth.ts) returns this
 * already-verified person instead of reading the web cookie. The store is set only by server code
 * in this process: nothing a client sends can put a user in it.
 *
 * Services import the website handlers lazily (`await import(...)`), so a mobile route only loads
 * the website code it actually calls.
 *
 * The website's answer is untyped; the mobile route turns it into its own validated schema, so the
 * mobile contract stays typed even though the logic is shared.
 */

/** The same fields `getAuthUser` returns for a web session. */
export type WebUser = {
  id: number;
  role: string;
  canPost: boolean;
  banned: boolean;
  handle: string;
  name: string;
  email: string;
  sessionVersion: number;
};

const store = new AsyncLocalStorage<WebUser>();

/** The person a website handler runs for, when called from a mobile route. */
export function bridgedWebUser(): WebUser | null {
  return store.getStore() ?? null;
}

export async function loadWebUser(userId: number): Promise<WebUser> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, canPost: true, banned: true, handle: true, name: true, email: true, sessionVersion: true },
  });
  if (!user) throw new ApiError("SESSION_EXPIRED", "Your session has ended. Please sign in again.");
  if (user.banned) throw new ApiError("ACCOUNT_BANNED", "This account is suspended.");
  return { ...user, role: String(user.role) };
}

type RouteHandler<P> = (request: NextRequest, context: { params: Promise<P> }) => Promise<Response> | Response;

export type WebAnswer = { status: number; json: any; retryAfter: string | null };

/** Calls a website route handler in this process, as [user]. */
export async function callWebRoute<P = Record<string, never>>(
  user: WebUser,
  handler: RouteHandler<P>,
  options: {
    method?: string;
    path: string;
    query?: Record<string, string | number | undefined | null>;
    body?: unknown;
    /** A multipart upload (file fields), sent as-is instead of [body]. */
    form?: FormData;
    params?: P;
    headers?: Record<string, string>;
  },
): Promise<WebAnswer> {
  const url = new URL(options.path, "http://albiz.internal");
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  }
  const request = new NextRequest(url, {
    method: options.method ?? "GET",
    headers: { ...(options.body !== undefined && !options.form ? { "content-type": "application/json" } : {}), ...options.headers },
    body: options.form ?? (options.body !== undefined ? JSON.stringify(options.body) : undefined),
  });
  const response = await store.run(user, () => handler(request, { params: Promise.resolve((options.params ?? {}) as P) }));
  const text = await response.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: response.status, json, retryAfter: response.headers.get("retry-after") };
}

/** The website's own sentence, when it gave one that is safe to show. */
function webMessage(json: any): string | null {
  const message = typeof json?.error === "string" ? json.error : typeof json?.message === "string" ? json.message : null;
  return message && message.length <= 200 ? message : null;
}

/**
 * Turns a website failure into the mobile error format. Success statuses pass through.
 * [notFound] and [conflict] let a route give a better sentence than the website's.
 */
export function throwIfWebFailed(answer: WebAnswer, words: { notFound?: string; invalid?: string } = {}): void {
  const { status, json } = answer;
  if (status < 400) return;
  switch (status) {
    case 400:
    case 409:
    case 422:
      throw new ApiError("VALIDATION_FAILED", words.invalid ?? webMessage(json) ?? "Some fields are missing or not valid.");
    case 401:
      throw new ApiError("UNAUTHORIZED", "Please sign in.");
    case 403:
      throw new ApiError("FORBIDDEN", webMessage(json) ?? "You can't do this.");
    case 404:
      throw new ApiError("NOT_FOUND", words.notFound ?? "This isn't here any more.");
    case 429: {
      const seconds = Number(answer.retryAfter);
      throw new ApiError("RATE_LIMITED", "Too many tries. Please wait a moment.", {
        headers: Number.isFinite(seconds) && seconds > 0 ? { "Retry-After": String(Math.ceil(seconds)) } : undefined,
      });
    }
    default:
      throw new Error(`Website route failed with ${status}: ${JSON.stringify(json)?.slice(0, 300)}`);
  }
}
