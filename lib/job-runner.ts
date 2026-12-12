import { recomputeAffinityJob } from "@/lib/affinity-job";
import { recomputeContentStatsJob } from "@/lib/content-stats-job";
import { deleteAccountFiles, purgeDueAccounts } from "@/server/services/account-deletion";
import { cleanupAuthData } from "@/server/services/auth-cleanup";
import { rollupRecMetricsJob } from "@/lib/rec-metrics";
import { pruneBehaviourEventsJob } from "@/lib/behaviour-retention";
/**
 * Works through the job queue; shared by the 5-minute and daily cron routes.
 *
 * Keeps taking small batches while there is time left. Email and push jobs run
 * a few at a time; everything else runs one at a time.
 */
import { reconcileCountersJob } from "@/lib/counter-reconcile";
import { pruneFeedSessionsJob } from "@/lib/feed-session";
import { claimJobs, completeJob, failJob, type ClaimedJob, type JobPayloads, type JobType } from "@/lib/job-queue";
import { processEmailJob, handleEmailJobFailure } from "@/lib/workers/email-worker";
import { processPushJob } from "@/lib/workers/push-worker";
import {
  pruneActivityLog, cleanupExpiredStories, cleanupReadNotifications, pruneEmailLogs,
} from "@/lib/workers/maintenance-worker";
import { processScheduledPublish, revertScheduledArticleToApproved } from "@/lib/workers/scheduled-publisher";
import { processScheduledShortPublish, revertScheduledShortToApproved } from "@/lib/workers/scheduled-short-publisher";
import { processScheduledAlert, markAlertFailed } from "@/lib/workers/alert-worker";
import { processCampaignEmail, markCampaignRecipientFailed } from "@/lib/workers/campaign-email-worker";
import { processCampaignPush } from "@/lib/workers/campaign-push-worker";
import { recomputeTrendingScores } from "@/lib/workers/trending-worker";
import { processGenerateThumbnailJob } from "@/lib/workers/thumbnail-worker";
import { processDomainProvisionSslJob, processDomainReconcileJob } from "@/lib/workers/domain-worker";
import { processSocialReliabilitySweepJob } from "@/lib/workers/social-sync-worker";

const BATCH_SIZE = 10;
/** No further batch is started after this; the routes are cut off at 60 s. */
const TIME_BUDGET_MS = 40_000;
const SEND_JOBS = new Set<string>(["send-email", "send-push", "send-campaign-email", "send-campaign-push"]);

/** How many sends run together. Lower it if the mail provider objects. */
function sendConcurrency(): number {
  const value = Number(process.env.JOB_SEND_CONCURRENCY);
  return Number.isInteger(value) && value >= 1 && value <= 20 ? value : 5;
}

export type JobResult = { jobId: string; type: string; status: "ok" | "failed"; error?: string };

async function execute(job: ClaimedJob): Promise<void> {
  const p = job.payload as any;
  switch (job.type as JobType) {
    case "send-email": return processEmailJob(p as JobPayloads["send-email"]);
    case "send-push": return processPushJob(p as JobPayloads["send-push"]);
    case "prune-activity-log": await pruneActivityLog(p?.archiveDays, p?.deleteDays); return;
    case "cleanup-expired-stories": await cleanupExpiredStories(); return;
    case "cleanup-notifications": await cleanupReadNotifications(p?.keepPerRecipient); return;
    case "prune-email-logs": await pruneEmailLogs(p?.retentionDays); return;
    case "recompute-affinity": await recomputeAffinityJob(); return;
    case "recompute-content-stats": await recomputeContentStatsJob(); return;
    case "rollup-rec-metrics": await rollupRecMetricsJob(p?.date); return;
    case "prune-behaviour-events": await pruneBehaviourEventsJob(); return;
    case "reconcile-counters": await reconcileCountersJob(); return;
    case "prune-feed-sessions": await pruneFeedSessionsJob(p?.retentionDays); return;
    case "publish-scheduled-article": await processScheduledPublish(p as JobPayloads["publish-scheduled-article"]); return;
    case "publish-scheduled-short": await processScheduledShortPublish(p as JobPayloads["publish-scheduled-short"]); return;
    case "send-scheduled-alert": await processScheduledAlert(p as JobPayloads["send-scheduled-alert"]); return;
    case "send-campaign-email": await processCampaignEmail(p as JobPayloads["send-campaign-email"]); return;
    case "send-campaign-push": await processCampaignPush(p as JobPayloads["send-campaign-push"]); return;
    case "recompute-trending": await recomputeTrendingScores(); return;
    case "generate-short-thumbnail": await processGenerateThumbnailJob(p as JobPayloads["generate-short-thumbnail"]); return;
    case "domain-provision-ssl": await processDomainProvisionSslJob(p as JobPayloads["domain-provision-ssl"]); return;
    case "domain-reconcile": await processDomainReconcileJob(); return;
    case "social-reliability-sweep": await processSocialReliabilitySweepJob(); return;
    case "purge-deleted-accounts": await purgeDueAccounts(); return;
    case "cleanup-auth-data": await cleanupAuthData(); return;
    case "delete-account-files": await deleteAccountFiles(p as JobPayloads["delete-account-files"]); return;
    default: throw new Error(`Unknown job type: ${job.type}`);
  }
}

/** Follow-up work when a job fails, some of it only on the last attempt. */
async function afterFailure(job: ClaimedJob, message: string): Promise<void> {
  const p = job.payload as any;
  const lastAttempt = job.attempts >= job.maxAttempts;
  if (job.type === "send-email") await handleEmailJobFailure(p, message).catch(() => {});
  if (!lastAttempt) return;
  if (job.type === "publish-scheduled-article") await revertScheduledArticleToApproved(p).catch(() => {});
  if (job.type === "publish-scheduled-short") await revertScheduledShortToApproved(p).catch(() => {});
  if (job.type === "send-scheduled-alert") await markAlertFailed(p).catch(() => {});
  if (job.type === "send-campaign-email") await markCampaignRecipientFailed(p, message).catch(() => {});
}

async function runOne(job: ClaimedJob): Promise<JobResult> {
  const start = Date.now();
  try {
    await execute(job);
    await completeJob(job.id);
    console.log(`[CRON] ${job.type} (${job.id}) in ${Date.now() - start}ms`);
    return { jobId: job.id, type: job.type, status: "ok" };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await afterFailure(job, message);
    await failJob(job.id, message, job.attempts, job.maxAttempts);
    console.error(`[CRON] ${job.type} (${job.id}) attempt ${job.attempts}/${job.maxAttempts}: ${message}`);
    return { jobId: job.id, type: job.type, status: "failed", error: message };
  }
}

async function runBatch(jobs: ClaimedJob[], results: JobResult[]): Promise<void> {
  for (const job of jobs.filter((j) => !SEND_JOBS.has(j.type))) results.push(await runOne(job));

  const sends = jobs.filter((j) => SEND_JOBS.has(j.type));
  const size = sendConcurrency();
  for (let i = 0; i < sends.length; i += size) {
    // Wait for the whole group before reporting a queue error from any of it
    const group = await Promise.allSettled(sends.slice(i, i + size).map(runOne));
    for (const r of group) {
      if (r.status === "rejected") throw r.reason;
      results.push(r.value);
    }
  }
}

/**
 * @param startedAt when the request began, so earlier work counts against the time
 * @param minimum   jobs to attempt even if the time is already used up
 */
export async function runDueJobs({ startedAt, minimum }: { startedAt: number; minimum: number }): Promise<JobResult[]> {
  const results: JobResult[] = [];
  while (results.length < minimum || Date.now() - startedAt < TIME_BUDGET_MS) {
    const jobs = await claimJobs(BATCH_SIZE);
    if (!jobs.length) break;
    await runBatch(jobs, results);
  }
  return results;
}
