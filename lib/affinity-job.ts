// Phase 6.3: rebuilds each recently-active user's UserAffinity rows FROM RAW EVENTS (last 90 days),
// so reruns never double count and a reset is never undone. Bounded: ~25 s deadline per run.
// Users who switched personalization off, or who may be minors (Q10), get no profile (rows deleted).
import { prisma } from "@/lib/prisma";
import { AffEvent, WEIGHTS, buildAffinity, dwellWeight, postFormat, topicsFromTags, videoLenBucket } from "@/lib/affinity";

const WINDOW_DAYS = 90;
const DEADLINE_MS = 25_000;
const MAX_USERS = 500;
const POST_WEIGHT: Record<string, number> = { like: WEIGHTS.like, comment: WEIGHTS.comment, follow_author: WEIGHTS.follow_from_content, scroll_past: WEIGHTS.scroll_past, not_interested: WEIGHTS.not_interested };
const SHORT_WEIGHT: Record<string, number> = { like: WEIGHTS.like, share: WEIGHTS.share, comment: WEIGHTS.comment, follow_after: WEIGHTS.follow_from_content, complete: WEIGHTS.video_complete, not_interested: WEIGHTS.not_interested };

export async function loadUserEvents(userId: number, since: Date): Promise<AffEvent[]> {
  const out: AffEvent[] = [];
  const posts = await prisma.$queryRaw<any[]>`
    SELECT e.action, e.value, e."createdAt" AS at, p."userId" AS author, p.tags, p.type::text AS type, p.title, p.image
    FROM "PostEngagement" e JOIN "Post" p ON p.id = e."postId"
    WHERE e."userId" = ${userId} AND e."createdAt" > ${since} AND p."userId" <> ${userId}
      AND e.action IN ('like','comment','follow_author','dwell','scroll_past','not_interested')`;
  for (const r of posts) {
    const w = r.action === "dwell" ? dwellWeight(Number(r.value)) : POST_WEIGHT[r.action];
    if (w === undefined || (r.action === "dwell" && Number(r.value) < 2)) continue;
    out.push({ weight: w, at: new Date(r.at).getTime(), author: r.author, topics: topicsFromTags(r.tags), format: postFormat(r) });
  }
  const saves = await prisma.$queryRaw<any[]>`
    SELECT s."createdAt" AS at, p."userId" AS author, p.tags, p.type::text AS type, p.title, p.image
    FROM "SavedPost" s JOIN "Post" p ON p.id = s."postId" WHERE s."userId" = ${userId} AND s."createdAt" > ${since} AND p."userId" <> ${userId}`;
  for (const r of saves) out.push({ weight: WEIGHTS.save, at: new Date(r.at).getTime(), author: r.author, topics: topicsFromTags(r.tags), format: postFormat(r) });
  const shares = await prisma.$queryRaw<any[]>`
    SELECT x."createdAt" AS at, p."userId" AS author, p.tags, p.type::text AS type, p.title, p.image
    FROM "PostShareEvent" x JOIN "Post" p ON p.id = x."postId" WHERE x."userId" = ${userId} AND x."createdAt" > ${since} AND p."userId" <> ${userId}`;
  for (const r of shares) out.push({ weight: WEIGHTS.share, at: new Date(r.at).getTime(), author: r.author, topics: topicsFromTags(r.tags), format: postFormat(r) });

  const shorts = await prisma.$queryRaw<any[]>`
    SELECT w.action, w."fastSkip", w."loopCount", w."durationMs", w."createdAt" AS at, s."userId" AS author, s.tags
    FROM "ShortWatchEvent" w JOIN "Short" s ON s.id = w."shortId"
    WHERE w."userId" = ${userId} AND w."createdAt" > ${since} AND s."userId" <> ${userId}`;
  for (const r of shorts) {
    const base = { at: new Date(r.at).getTime(), author: r.author, topics: topicsFromTags(r.tags), format: "short", videoLen: videoLenBucket(r.durationMs) };
    const w = r.action === "skip" ? (r.fastSkip ? WEIGHTS.fast_skip : undefined) : SHORT_WEIGHT[r.action];
    if (w !== undefined) out.push({ weight: w, ...base });
    if (r.loopCount > 0) out.push({ weight: WEIGHTS.replay, ...base });
  }
  const visits = await prisma.$queryRaw<any[]>`
    SELECT "createdAt" AS at, "targetUserId" AS author FROM "UserActivityEvent"
    WHERE "userId" = ${userId} AND type = 'profile_visit' AND "createdAt" > ${since} AND "targetUserId" IS NOT NULL`;
  for (const r of visits) out.push({ weight: WEIGHTS.profile_visit, at: new Date(r.at).getTime(), author: r.author });
  const unf = await prisma.$queryRaw<any[]>`SELECT "createdAt" AS at, "followingId" AS author FROM "UserUnfollowEvent" WHERE "followerId" = ${userId} AND "createdAt" > ${since}`;
  for (const r of unf) out.push({ weight: WEIGHTS.unfollow, at: new Date(r.at).getTime(), author: r.author });
  return out;
}

export async function recomputeUser(userId: number, now = Date.now()): Promise<number> {
  const since = new Date(now - WINDOW_DAYS * 86_400_000);
  const events = await loadUserEvents(userId, since);
  const ov = await prisma.$queryRaw<{ kind: string; key: string; direction: string; createdAt: Date }[]>`
    SELECT kind, key, direction, "createdAt" FROM "UserPreferenceOverride" WHERE "userId" = ${userId} AND ("expiresAt" IS NULL OR "expiresAt" > NOW())`;
  const removed = new Set<string>();
  for (const o of ov) {
    if (o.direction === "remove") removed.add(`${o.kind}:${o.key}`);
    else if (o.direction === "less") {
      const at = new Date(o.createdAt).getTime();
      events.push(o.kind === "author" ? { weight: WEIGHTS.show_less, at, author: Number(o.key) } : { weight: WEIGHTS.show_less, at, topics: [{ topicId: o.key, weight: 1 }] });
    }
  }
  const pref = await prisma.$queryRaw<{ resetAt: Date | null }[]>`SELECT "resetAt" FROM "UserRecPrefs" WHERE "userId" = ${userId}`;
  const resetAt = pref[0]?.resetAt ? new Date(pref[0].resetAt).getTime() : null;
  const rows = buildAffinity(events, now, { resetAt, removed });
  await prisma.$transaction(async tx => {
    await tx.$executeRaw`DELETE FROM "UserAffinity" WHERE "userId" = ${userId}`;
    if (rows.length) {
      await tx.$executeRaw`
        INSERT INTO "UserAffinity" ("userId", kind, key, "shortScore", "longScore", "negScore", evidence, "updatedAt")
        SELECT ${userId}, k, y, s, l, n, e, NOW()
        FROM unnest(${rows.map(r => r.kind)}::text[], ${rows.map(r => r.key)}::text[], ${rows.map(r => r.shortScore)}::float8[],
                    ${rows.map(r => r.longScore)}::float8[], ${rows.map(r => r.negScore)}::float8[], ${rows.map(r => r.evidence)}::int[]) AS t(k, y, s, l, n, e)`;
    }
  });
  return rows.length;
}

export async function recomputeAffinityJob(): Promise<{ users: number; removed: number }> {
  const started = Date.now();
  // People who must not have a profile: personalization off, or possibly a minor.
  const removed = await prisma.$executeRaw`
    DELETE FROM "UserAffinity" WHERE "userId" IN (
      SELECT "userId" FROM "UserRecPrefs" WHERE "personalizationEnabled" = false
      UNION SELECT id FROM "User" WHERE "birthYear" IS NOT NULL AND "birthYear" > EXTRACT(YEAR FROM NOW())::int - 18)`;
  const candidates = await prisma.$queryRaw<{ id: number }[]>`
    SELECT u.id FROM "User" u
    JOIN (SELECT "userId", max(day) AS d FROM "UserActiveDay" WHERE day >= (NOW() AT TIME ZONE 'UTC')::date - 1 GROUP BY 1) a ON a."userId" = u.id
    WHERE (u."birthYear" IS NULL OR u."birthYear" <= EXTRACT(YEAR FROM NOW())::int - 18)
      AND NOT EXISTS (SELECT 1 FROM "UserRecPrefs" rp WHERE rp."userId" = u.id AND rp."personalizationEnabled" = false)
      AND NOT EXISTS (SELECT 1 FROM "UserAffinity" ua WHERE ua."userId" = u.id AND ua."updatedAt" > NOW() - INTERVAL '6 hours')
    ORDER BY a.d DESC LIMIT ${MAX_USERS}`;
  let users = 0;
  for (const c of candidates) {
    if (Date.now() - started > DEADLINE_MS) break;
    try { await recomputeUser(c.id); users++; } catch (e) { console.error("[affinity] user failed", c.id, (e as Error).message); }
  }
  console.log(`[recompute-affinity] users=${users}/${candidates.length} removed=${removed}`);
  return { users, removed };
}
