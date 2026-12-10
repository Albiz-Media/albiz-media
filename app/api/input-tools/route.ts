import { fetchWithTimeout, QUICK_TIMEOUT_MS } from "@/lib/fetch-timeout";
import type { NextRequest } from "next/server";
import { guardSignedIn } from "@/lib/api-guard";
export async function GET(req: NextRequest) {
  const refused = await guardSignedIn(req, "input-tools", 240);
  if (refused) return refused;

  const { searchParams } = new URL(req.url);
  const text = searchParams.get("text") ?? "";
  const itc = searchParams.get("itc") ?? "";

  if (!text || !itc) return Response.json([]);

  try {
    const res = await fetchWithTimeout(
      `https://inputtools.google.com/request?text=${encodeURIComponent(text)}&itc=${encodeURIComponent(itc)}&num=5&cp=0&cs=1&ie=utf-8&oe=utf-8`,
      {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Accept": "application/json, text/plain, */*",
          "Referer": "https://www.google.com/",
        },
      }, QUICK_TIMEOUT_MS);
    if (!res.ok) return Response.json([]);
    const data = await res.json();
    return Response.json(data);
  } catch {
    return Response.json([]);
  }
}
