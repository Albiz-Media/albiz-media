/**
 * Remembers when each cron route last ran, so /api/health can say that the
 * scheduler stopped, and pings an optional dead-man's-switch.
 *
 * Both are best-effort: neither may ever fail or slow down a cron run for long.
 */
import { prisma } from "@/lib/prisma";

export type CronName = "minute" | "daily";

const KEYS: Record<CronName, string> = {
  minute: "cron_last_run",
  daily: "cron_daily_last_run",
};

/** The minute cron is "stalled" after this long without a run. */
export const STALL_AFTER_SECONDS = 300;

const PING_TIMEOUT_MS = 5_000;

export interface CronRunInfo {
  ageSeconds: number;
  ok: boolean;
}

export interface CronHealth {
  status: "ok" | "stalled" | "off" | "never";
  minute: CronRunInfo | null;
  daily: CronRunInfo | null;
}

/** Records the run and pings HEALTHCHECK_PING_URL (`/fail` appended when not ok). */
export async function finishCronRun(name: CronName, ok: boolean): Promise<void> {
  await Promise.all([record(name, ok), ping(ok)]);
}

async function record(name: CronName, ok: boolean): Promise<void> {
  const value = { at: new Date().toISOString(), ok };
  try {
    await prisma.adminSetting.upsert({
      where: { key: KEYS[name] },
      create: { key: KEYS[name], value },
      update: { value },
    });
  } catch (err) {
    console.error(`[CRON] Could not record the ${name} heartbeat:`, err);
  }
}

async function ping(ok: boolean): Promise<void> {
  const url = process.env.HEALTHCHECK_PING_URL;
  if (!url) return;
  try {
    await fetch(ok ? url : `${url.replace(/\/+$/, "")}/fail`, {
      method: "POST",
      signal: AbortSignal.timeout(PING_TIMEOUT_MS),
    });
  } catch {
    // The monitor alerts by itself when pings stop arriving.
    console.warn("[CRON] Healthcheck ping failed");
  }
}

function toRunInfo(value: unknown, now: number): CronRunInfo | null {
  const run = value as { at?: unknown; ok?: unknown } | null | undefined;
  const at = typeof run?.at === "string" ? Date.parse(run.at) : NaN;
  if (Number.isNaN(at)) return null;
  return { ageSeconds: Math.max(0, Math.round((now - at) / 1000)), ok: run?.ok === true };
}

export function describeCron(
  rows: Array<{ key: string; value: unknown }>,
  enabled: boolean,
  now: number = Date.now(),
): CronHealth {
  const find = (name: CronName) => toRunInfo(rows.find((r) => r.key === KEYS[name])?.value, now);
  const minute = find("minute");
  const daily = find("daily");

  let status: CronHealth["status"];
  if (!enabled) status = "off";
  else if (!minute) status = "never";
  else status = minute.ageSeconds > STALL_AFTER_SECONDS ? "stalled" : "ok";

  return { status, minute, daily };
}

export async function readCronHealth(): Promise<CronHealth> {
  const rows = await prisma.adminSetting.findMany({
    where: { key: { in: Object.values(KEYS) } },
    select: { key: true, value: true },
  });
  return describeCron(rows, process.env.CRON_ENABLED === "true");
}
