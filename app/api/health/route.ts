/**
 * GET /api/health — public, used by the Docker healthcheck, the deploy
 * workflow and uptime monitors. No secrets or error details in the answer.
 *
 * 503 only when the database cannot be reached. A stopped scheduler is
 * reported in the body but stays 200: restarting the app would not fix it.
 */
import { NextResponse } from "next/server";
import { readCronHealth, type CronHealth } from "@/lib/cron-heartbeat";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const DB_TIMEOUT_MS = 3_000;

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("database check timed out")), DB_TIMEOUT_MS);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

async function check(): Promise<CronHealth | null> {
  try {
    await withTimeout(prisma.$queryRaw`SELECT 1`);
  } catch (err) {
    console.error("[health] Database check failed:", err);
    return null;
  }
  try {
    return await withTimeout(readCronHealth());
  } catch (err) {
    // The database answers but the settings table does not: not migrated.
    console.error("[health] Could not read the cron heartbeat:", err);
    return null;
  }
}

export async function GET() {
  const cron = await check();
  return NextResponse.json(
    cron ? { status: "ok", database: "ok", cron } : { status: "error", database: "down" },
    { status: cron ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
