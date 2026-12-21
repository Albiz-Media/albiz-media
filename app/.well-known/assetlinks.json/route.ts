/**
 * GET /.well-known/assetlinks.json — tells Android which app may open the website's addresses
 * (Digital Asset Links). Public. See server/services/app-links.ts for the rules.
 */
import { NextResponse } from "next/server";
import { buildAssetLinks, readAppLinkEnv } from "@/server/services/app-links";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(buildAssetLinks(readAppLinkEnv()), {
    headers: { "cache-control": "public, max-age=3600", "content-type": "application/json" },
  });
}
