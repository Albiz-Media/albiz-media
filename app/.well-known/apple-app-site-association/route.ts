/**
 * GET /.well-known/apple-app-site-association — tells iPhones which website addresses open the
 * Albiz app. Public. Apple fetches it without following a redirect and wants JSON, so it is
 * served here with an explicit content type (the file has no extension). See
 * server/services/app-links.ts for the rules.
 */
import { NextResponse } from "next/server";
import { buildAppleAppSiteAssociation, readAppLinkEnv } from "@/server/services/app-links";
import { RESERVED_HANDLES } from "@/server/services/profile-edit";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(buildAppleAppSiteAssociation(readAppLinkEnv(), RESERVED_HANDLES), {
    headers: { "cache-control": "public, max-age=3600", "content-type": "application/json" },
  });
}
