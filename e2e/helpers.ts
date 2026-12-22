import { request as pwRequest, type APIRequestContext } from "@playwright/test";
import path from "node:path";

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

// Cross-role tests (e.g. user A acting on user B's content) need more than
// one identity at once, independent of whichever E2E_ROLE the project is
// configured with. This loads a specific captured session directly by role
// name — see e2e/.auth/<role>.json, produced by e2e/auth/capture-session.mjs.
export async function authedRequest(role: string): Promise<APIRequestContext> {
  return pwRequest.newContext({
    baseURL,
    storageState: path.join(process.cwd(), "e2e", ".auth", `${role}.json`),
  });
}

export async function anonRequest(): Promise<APIRequestContext> {
  // Explicitly empty: with E2E_ROLE set, Playwright would otherwise give this context the saved session.
  return pwRequest.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
}

export async function currentUserId(ctx: APIRequestContext): Promise<number> {
  const res = await ctx.get("/api/auth/session");
  const body = await res.json();
  return body?.user?.id;
}
