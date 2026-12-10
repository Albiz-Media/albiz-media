import { randomUUID } from "crypto";
import type { NextRequest } from "next/server";
import { assertSupportedBuild } from "@/server/services/app-config";
import { parseClientInfo, type ClientInfo } from "./client-info";
import { ApiError } from "./errors";
import { fail } from "./respond";

export type MobileContext<P> = {
  request: NextRequest;
  requestId: string;
  client: ClientInfo | null;
  params: P;
};

const REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/;

/**
 * Wraps every `/api/mobile/v1` route: request id, minimum app build, and one
 * error format. Unexpected errors are logged and never shown to the app.
 */
export function mobileRoute<P = Record<string, never>>(
  run: (context: MobileContext<P>) => Promise<Response>,
  options: { allowOldBuilds?: boolean } = {},
) {
  return async (request: NextRequest, context: { params: Promise<P> }): Promise<Response> => {
    const sent = request.headers.get("x-request-id");
    const requestId = sent && REQUEST_ID.test(sent) ? sent : randomUUID();

    let response: Response;
    try {
      const client = parseClientInfo(request.headers.get("x-client-info"));
      if (!options.allowOldBuilds) await assertSupportedBuild(client);
      response = await run({ request, requestId, client, params: await context.params });
    } catch (error) {
      if (error instanceof ApiError) {
        response = fail(error, requestId);
      } else {
        console.error(`[mobile-api] ${request.method} ${request.nextUrl.pathname} requestId=${requestId}`, error);
        response = fail(new ApiError("INTERNAL_ERROR", "Something went wrong. Please try again."), requestId);
      }
    }
    response.headers.set("X-Request-Id", requestId);
    return response;
  };
}
