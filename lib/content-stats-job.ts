// Phase 6.4: per-item quality counters for content from the last 30 days (distinct users).
// Set-based and idempotent (upsert). Impressions before the Phase 2 cut-over mean "served", not "viewed".
import { prisma } from "@/lib/prisma";

export async function recomputeContentStatsJob(): Promise<{ posts: number; shorts: number }> {
  const posts = await prisma.$executeRaw`
    INSERT INTO "ContentStats" ("contentType","contentId",impressions,likes,comments,shares,saves,completions,skips,"watchPctSum","watchCount",negatives,"updatedAt")
    SELECT 'post', p.id,
      (SELECT count(DISTINCT "userId") FROM "PostImpression" WHERE "postId" = p.id),
      (SELECT count(*) FROM "PostLike" WHERE "postId" = p.id),
      (SELECT count(DISTINCT "userId") FROM "PostComment" WHERE "postId" = p.id),
      (SELECT count(DISTINCT "userId") FROM "PostShareEvent" WHERE "postId" = p.id AND "userId" IS NOT NULL),
      (SELECT count(DISTINCT "userId") FROM "SavedPost" WHERE "postId" = p.id),
      0, 0, 0, 0,
      (SELECT count(DISTINCT "userId") FROM "PostEngagement" WHERE "postId" = p.id AND action = 'not_interested'),
      NOW()
    FROM "Post" p WHERE p."createdAt" > NOW() - INTERVAL '30 days' AND p.status = 'published'
    ON CONFLICT ("contentType","contentId") DO UPDATE SET
      impressions = EXCLUDED.impressions, likes = EXCLUDED.likes, comments = EXCLUDED.comments, shares = EXCLUDED.shares,
      saves = EXCLUDED.saves, negatives = EXCLUDED.negatives, "updatedAt" = NOW()`;
  const shorts = await prisma.$executeRaw`
    INSERT INTO "ContentStats" ("contentType","contentId",impressions,likes,comments,shares,saves,completions,skips,"watchPctSum","watchCount",negatives,"updatedAt")
    SELECT 'short', s.id,
      (SELECT count(DISTINCT "userId") FROM "ShortWatchEvent" WHERE "shortId" = s.id AND "userId" IS NOT NULL AND action IN ('view','watch','complete','skip')),
      (SELECT count(*) FROM "ShortLike" WHERE "shortId" = s.id),
      (SELECT count(DISTINCT "userId") FROM "ShortComment" WHERE "shortId" = s.id),
      (SELECT count(DISTINCT "userId") FROM "ShortWatchEvent" WHERE "shortId" = s.id AND action = 'share' AND "userId" IS NOT NULL),
      (SELECT count(DISTINCT "userId") FROM "SavedShort" WHERE "shortId" = s.id),
      (SELECT count(*) FROM "ShortWatchEvent" WHERE "shortId" = s.id AND "playbackId" IS NOT NULL AND completed),
      (SELECT count(*) FROM "ShortWatchEvent" WHERE "shortId" = s.id AND "playbackId" IS NOT NULL AND "fastSkip"),
      COALESCE((SELECT sum("watchPct") FROM "ShortWatchEvent" WHERE "shortId" = s.id AND "playbackId" IS NOT NULL), 0),
      (SELECT count(*) FROM "ShortWatchEvent" WHERE "shortId" = s.id AND "playbackId" IS NOT NULL),
      (SELECT count(DISTINCT "userId") FROM "ShortWatchEvent" WHERE "shortId" = s.id AND action = 'not_interested' AND "userId" IS NOT NULL),
      NOW()
    FROM "Short" s WHERE s."createdAt" > NOW() - INTERVAL '30 days' AND s.status = 'published'
    ON CONFLICT ("contentType","contentId") DO UPDATE SET
      impressions = EXCLUDED.impressions, likes = EXCLUDED.likes, comments = EXCLUDED.comments, shares = EXCLUDED.shares,
      saves = EXCLUDED.saves, completions = EXCLUDED.completions, skips = EXCLUDED.skips, "watchPctSum" = EXCLUDED."watchPctSum",
      "watchCount" = EXCLUDED."watchCount", negatives = EXCLUDED.negatives, "updatedAt" = NOW()`;
  console.log(`[recompute-content-stats] posts=${posts} shorts=${shorts}`);
  return { posts, shorts };
}
