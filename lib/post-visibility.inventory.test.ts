import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * Circle-only posts must stay hidden everywhere posts appear. Every source file that reads the
 * Post table either uses lib/post-visibility, or is listed below with the reason it needs none.
 * A new post query fails this test until someone decides which.
 */

const ROOT = join(__dirname, "..");
const READS_POSTS = /FROM "Post"|JOIN "Post"|prisma\.post\.(findMany|findFirst|findUnique|count|aggregate|groupBy)/;

const STAFF_OR_OWNER = /^app\/api\/(admin|editor|author|analytics)\//;

const NO_VISIBILITY_NEEDED: Record<string, string> = {
  "app/api/circle/posts/route.ts": "Circle members and admins only (403 for everyone else)",
  "app/api/circle/members/route.ts": "ranks people by totals; shows no post",
  "app/api/explore/users/route.ts": "ranks people by totals; shows no post",
  "app/api/users/suggested/route.ts": "ranks people by totals; shows no post",
  "app/api/users/stats/route.ts": "a count, no post content",
  "app/api/follow/route.ts": "records which post led to a follow; shows nothing",
  "app/article/[id]/page.tsx": "articles only (always public)",
  "app/author/[username]/page.tsx": "articles only (always public)",
  "app/lib/algorithm/candidates.ts": "feed pools; /api/feed filters them with dropHiddenPosts, and the trending worker only scores",
  "app/lib/algorithm/trendingSignals.ts": "engagement numbers for ids chosen elsewhere",
  "app/lib/algorithm/shorts/scorer.ts": "Shorts ranking",
  "lib/affinity-job.ts": "background scoring, shows nothing",
  "lib/alert-scheduler.ts": "editorial reminders about articles",
  "lib/content-stats-job.ts": "background numbers",
  "lib/counter-reconcile.ts": "background counter repair",
  "lib/creator-rank.ts": "ranks people, shows no post",
  "lib/editor-assignment.ts": "editorial workflow (articles)",
  "lib/events.ts": "records events for posts already shown",
  "lib/profile-analytics.ts": "the owner's own analytics",
  "lib/profile-social.ts": "counts, no post content",
  "lib/rec-metrics.ts": "admin metrics",
  "lib/workers/maintenance-worker.ts": "background maintenance",
  "lib/workers/scheduled-publisher.ts": "publishes scheduled articles",
  "server/services/account-deletion.ts": "deletes the account owner's own posts",
  "server/services/feed.ts": "single post goes through /api/feed (checked) and toFeedItems (checked)",
  "server/services/social.ts": "reads a count after the guarded like route",
};

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" ? [] : sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("post visibility inventory", () => {
  const files = ["app", "lib", "server"].flatMap((dir) => sourceFiles(join(ROOT, dir)));
  const readers = files
    .map((path) => ({ rel: relative(ROOT, path), text: readFileSync(path, "utf8") }))
    .filter(({ text }) => READS_POSTS.test(text));

  it("every file that reads posts applies the visibility rule or says why not", () => {
    const missing = readers
      .filter(({ rel, text }) => !text.includes("lib/post-visibility") && !STAFF_OR_OWNER.test(rel) && !(rel in NO_VISIBILITY_NEEDED))
      .map(({ rel }) => rel);
    expect(missing).toEqual([]);
  });

  it("the exception list has no stale entries", () => {
    const readerSet = new Set(readers.map(({ rel }) => rel));
    const stale = Object.keys(NO_VISIBILITY_NEEDED).filter(
      (rel) => !readerSet.has(rel) || readers.find((r) => r.rel === rel)!.text.includes("lib/post-visibility"),
    );
    expect(stale).toEqual([]);
  });
});
