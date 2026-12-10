import { NextRequest, NextResponse } from "next/server";
import { finishCronRun } from "@/lib/cron-heartbeat";
import { runDueJobs, type JobResult } from "@/lib/job-runner";
import { recoverZombieJobs, enqueue } from "@/lib/job-queue";
import { enqueueWorkflowReminders } from "@/lib/alert-scheduler";
import { isTrendingRecomputeDue } from "@/lib/workers/trending-worker";
import { runTopicsWorker } from "@/lib/workers/topics-worker";
import { isSocialSyncDue } from "@/lib/workers/social-sync-worker";

// Vercel automatically provides CRON_SECRET and sends it as Authorization: Bearer <secret>
function isAuthorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error("[CRON] CRON_SECRET is not set — endpoint is unprotected");
    return false;
  }
  const header = request.headers.get("authorization");
  return header === `Bearer ${secret}`;
}

export const maxDuration = 60; // seconds — Vercel Pro allows up to 60s

export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startedAt = Date.now();
  let results: JobResult[] = [];

  // Recover jobs stuck in 'processing' from previous serverless executions that were
  // terminated before they could mark themselves complete or failed.
  let recovered = 0;
  try {
    recovered = await recoverZombieJobs(5);
  } catch (err) {
    console.error("[CRON] Zombie recovery failed:", err);
  }

  // Trending recompute runs on a 5-15 min cadence via this same per-minute
  // cron — a dedup gate against TrendingScore's own last-run timestamp
  // stands in for a dedicated cron entry, same pattern as cron/daily's
  // per-type dedup guard for its own periodic tasks.
  try {
    if (await isTrendingRecomputeDue()) {
      // The Job table has a partial unique index on (type) WHERE status='pending'
      // (added in migration 20260707000001_audit_fixes). A second concurrent cron
      // invocation that also passes the isTrendingRecomputeDue() check will hit a
      // P2002 unique-constraint violation here — treat that as a no-op.
      await enqueue("recompute-trending", {});
    }
  } catch (err: any) {
    if (err?.code === "P2002") {
      // A pending recompute job already exists — this is expected under concurrent cron runs.
    } else {
      console.error("[CRON] Trending dedup-gate check failed:", err);
    }
  }

  // Topics worker runs on the same cadence; independent from post-level trending
  try {
    await runTopicsWorker();
  } catch (err) {
    console.error("[CRON] Topics worker failed:", err);
  }

  // Social inbox reliability sweep — Twitter DM polling plus attachment/send
  // retry — on the same dedup-gate pattern as trending above.
  try {
    if (await isSocialSyncDue()) {
      await enqueue("social-reliability-sweep", {});
    }
  } catch (err: any) {
    if (err?.code === "P2002") {
      // A pending sweep job already exists — expected under concurrent cron runs.
    } else {
      console.error("[CRON] Social sync dedup-gate check failed:", err);
    }
  }

  try {
    results = await runDueJobs({ startedAt, minimum: 20 });
  } catch (err) {
    console.error("[CRON] Fatal error claiming jobs:", err);
    await finishCronRun("minute", false);
    return NextResponse.json({ error: "Internal error claiming jobs" }, { status: 500 });
  }

  // Auto-enqueue editorial workflow reminders (review overdue, approval pending).
  // Runs after job processing to avoid competing for the 60s execution budget.
  // Fire-and-forget — a failure here does not affect the job processing response.
  let reminders: { reviewOverdue: number; approvalPending: number } | null = null;
  try {
    reminders = await enqueueWorkflowReminders();
  } catch (err) {
    console.error("[CRON] Workflow reminder scheduling failed:", err);
  }

  await finishCronRun("minute", true);

  return NextResponse.json({
    recovered,
    processed: results.length,
    ok:        results.filter((r) => r.status === "ok").length,
    failed:    results.filter((r) => r.status === "failed").length,
    results,
    reminders,
  });
}
