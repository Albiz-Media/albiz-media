import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const h = vi.hoisted(() => ({
  claimJobs: vi.fn(), completeJob: vi.fn(), failJob: vi.fn(),
  campaignEmail: vi.fn(), recipientFailed: vi.fn(), publish: vi.fn(), revert: vi.fn(),
}));

vi.mock("@/lib/job-queue", () => ({ claimJobs: h.claimJobs, completeJob: h.completeJob, failJob: h.failJob }));
vi.mock("@/lib/workers/email-worker", () => ({ processEmailJob: vi.fn(), handleEmailJobFailure: vi.fn() }));
vi.mock("@/lib/workers/push-worker", () => ({ processPushJob: vi.fn() }));
vi.mock("@/lib/workers/maintenance-worker", () => ({}));
vi.mock("@/lib/workers/scheduled-publisher", () => ({ processScheduledPublish: h.publish, revertScheduledArticleToApproved: h.revert }));
vi.mock("@/lib/workers/scheduled-short-publisher", () => ({}));
vi.mock("@/lib/workers/alert-worker", () => ({}));
vi.mock("@/lib/workers/campaign-email-worker", () => ({ processCampaignEmail: h.campaignEmail, markCampaignRecipientFailed: h.recipientFailed }));
vi.mock("@/lib/workers/campaign-push-worker", () => ({}));
vi.mock("@/lib/workers/trending-worker", () => ({}));
vi.mock("@/lib/workers/thumbnail-worker", () => ({}));
vi.mock("@/lib/workers/domain-worker", () => ({}));
vi.mock("@/lib/workers/social-sync-worker", () => ({}));

import { runDueJobs } from "./job-runner";

const job = (id: string, type = "send-campaign-email", attempts = 1) => ({
  id, type, attempts, maxAttempts: 3, payload: { id },
});
/** A queue that hands each job out once. */
function queue(jobs: ReturnType<typeof job>[]) {
  const waiting = [...jobs];
  h.claimJobs.mockImplementation(async (limit: number) => waiting.splice(0, limit));
  return waiting;
}
const tick = () => new Promise((r) => setTimeout(r, 0));
let running = 0;
let most = 0;
const slowSend = async () => {
  most = Math.max(most, ++running);
  await tick();
  running--;
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.recipientFailed.mockResolvedValue(undefined);
  h.revert.mockResolvedValue(undefined);
  running = 0;
  most = 0;
});
afterEach(() => vi.unstubAllEnvs());

describe("job runner", () => {
  it("empties a long queue, running each job once and at most 5 sends together", async () => {
    queue(Array.from({ length: 87 }, (_, i) => job(`j${i}`)));
    h.campaignEmail.mockImplementation(slowSend);
    const results = await runDueJobs({ startedAt: Date.now(), minimum: 20 });
    expect(results).toHaveLength(87);
    expect(new Set(h.campaignEmail.mock.calls.map((c) => c[0].id)).size).toBe(87);
    expect(h.completeJob).toHaveBeenCalledTimes(87);
    expect(most).toBe(5);
  });

  it("runs other jobs one at a time and honours the send setting", async () => {
    vi.stubEnv("JOB_SEND_CONCURRENCY", "2");
    queue([1, 2, 3].map((i) => job(`p${i}`, "publish-scheduled-article")));
    h.publish.mockImplementation(slowSend);
    await runDueJobs({ startedAt: Date.now(), minimum: 20 });
    expect(most).toBe(1);

    most = 0;
    queue([1, 2, 3, 4].map((i) => job(`s${i}`)));
    h.campaignEmail.mockImplementation(slowSend);
    await runDueJobs({ startedAt: Date.now(), minimum: 20 });
    expect(most).toBe(2);
  });

  it("records a failure without stopping the others", async () => {
    queue([job("ok1"), job("bad", "send-campaign-email", 3), job("ok2"), job("early", "send-campaign-email", 1)]);
    h.campaignEmail.mockImplementation(async (p: { id: string }) => {
      if (p.id === "bad" || p.id === "early") throw new Error("rejected");
    });
    const results = await runDueJobs({ startedAt: Date.now(), minimum: 20 });
    expect(results.filter((r) => r.status === "ok")).toHaveLength(2);
    expect(h.failJob).toHaveBeenCalledWith("bad", "rejected", 3, 3);
    expect(h.failJob).toHaveBeenCalledWith("early", "rejected", 1, 3);
    expect(h.recipientFailed).toHaveBeenCalledTimes(1); // only the last attempt
  });

  it("starts no new batch once the time is used, beyond the minimum", async () => {
    const left = queue(Array.from({ length: 50 }, (_, i) => job(`j${i}`)));
    const results = await runDueJobs({ startedAt: Date.now() - 60_000, minimum: 20 });
    expect(results).toHaveLength(20);
    expect(left).toHaveLength(30); // never claimed, so nothing is left half done
  });

  it("passes a queue error to the route", async () => {
    h.claimJobs.mockRejectedValue(new Error("db down"));
    await expect(runDueJobs({ startedAt: Date.now(), minimum: 20 })).rejects.toThrow("db down");
  });
});
