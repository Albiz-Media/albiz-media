// Nightly rollup into RecDailyMetric (plan 9.1). Idempotent: re-running a day overwrites it.
// Everything is computed from existing tables for one UTC day; nothing is read live by the dashboard.
import { prisma } from "@/lib/prisma";

type Row = { date: string; surface: string; variant: string; metric: string; numerator: number; denominator: number };

export function gini(values: number[]): number {
  const v = values.filter(x => x >= 0).sort((a, b) => a - b);
  const n = v.length, sum = v.reduce((s, x) => s + x, 0);
  if (n === 0 || sum === 0) return 0;
  let cum = 0;
  for (let i = 0; i < n; i++) cum += (i + 1) * v[i];
  return (2 * cum) / (n * sum) - (n + 1) / n;
}
export function topShare(values: number[], fraction: number): { top: number; total: number } {
  const v = [...values].sort((a, b) => b - a);
  const total = v.reduce((s, x) => s + x, 0);
  const k = Math.max(1, Math.ceil(v.length * fraction));
  return { top: v.slice(0, k).reduce((s, x) => s + x, 0), total };
}

const POS = `('like','comment','share','follow_author')`;

export async function computeDailyMetrics(day: string): Promise<number> {
  const rows: Row[] = [];
  const add = (surface: string, variant: string, metric: string, numerator: number, denominator = 0) =>
    rows.push({ date: day, surface, variant, metric, numerator: Number(numerator) || 0, denominator: Number(denominator) || 0 });

  // ── Home: impressions → engagement, relevance proxy, negative feedback, per variant
  const imp = await prisma.$queryRawUnsafe<any[]>(`
    SELECT COALESCE(fs.variant, 'none') AS v, count(*)::int AS imps,
      count(*) FILTER (WHERE EXISTS (SELECT 1 FROM "PostEngagement" e WHERE e."userId" = pi."userId" AND e."postId" = pi."postId" AND e.action IN ('like','comment','share') AND e."createdAt" >= pi."seenAt" AND e."createdAt" < pi."seenAt" + interval '1 day'))::int AS eng,
      count(*) FILTER (WHERE EXISTS (SELECT 1 FROM "PostEngagement" e WHERE e."userId" = pi."userId" AND e."postId" = pi."postId" AND e."createdAt" >= pi."seenAt" AND e."createdAt" < pi."seenAt" + interval '1 day' AND (e.action IN ${POS} OR (e.action = 'dwell' AND e.value >= 8))))::int AS rel,
      count(*) FILTER (WHERE EXISTS (SELECT 1 FROM "PostEngagement" e WHERE e."userId" = pi."userId" AND e."postId" = pi."postId" AND e.action = 'not_interested' AND e."createdAt" >= pi."seenAt" AND e."createdAt" < pi."seenAt" + interval '1 day'))::int AS neg
    FROM "PostImpression" pi LEFT JOIN "FeedSession" fs ON fs.id::text = pi."sessionId"
    WHERE pi."seenAt" >= $1::date AND pi."seenAt" < $1::date + 1 GROUP BY 1`, day);
  const tot = { imps: 0, eng: 0, rel: 0, neg: 0 };
  for (const r of imp) {
    add("home", r.v, "impressions", r.imps);
    add("home", r.v, "impression_to_engagement", r.eng, r.imps);
    add("home", r.v, "relevance_proxy", r.rel, r.imps);
    add("home", r.v, "negative_feedback_per_1000", r.neg * 1000, r.imps);
    tot.imps += r.imps; tot.eng += r.eng; tot.rel += r.rel; tot.neg += r.neg;
  }
  add("home", "all", "impressions", tot.imps);
  add("home", "all", "impression_to_engagement", tot.eng, tot.imps);
  add("home", "all", "relevance_proxy", tot.rel, tot.imps);
  add("home", "all", "negative_feedback_per_1000", tot.neg * 1000, tot.imps);

  // ── Creator distribution (impressions received per author)
  const per = await prisma.$queryRawUnsafe<{ n: number }[]>(`
    SELECT count(*)::int AS n FROM "PostImpression" pi JOIN "Post" p ON p.id = pi."postId"
    WHERE pi."seenAt" >= $1::date AND pi."seenAt" < $1::date + 1 GROUP BY p."userId"`, day);
  const counts = per.map(r => r.n);
  if (counts.length) {
    const t1 = topShare(counts, 0.01), t10 = topShare(counts, 0.10);
    add("home", "all", "creator_top1pct_share", t1.top, t1.total);
    add("home", "all", "creator_top10pct_share", t10.top, t10.total);
    add("home", "all", "creator_gini", gini(counts) * 10000, 10000);
    add("home", "all", "creators_reached", counts.length);
  }

  // ── Shorts: one summary row per playback (signed-in users only)
  const sh = await prisma.$queryRawUnsafe<any[]>(`
    SELECT COALESCE(fs.variant, 'none') AS v, count(*)::int AS plays,
      count(*) FILTER (WHERE w.completed)::int AS done,
      count(*) FILTER (WHERE w."fastSkip")::int AS fast,
      COALESCE(sum(w."watchedMs"), 0)::float AS ms
    FROM "ShortWatchEvent" w LEFT JOIN "FeedSession" fs ON fs.id::text = w."feedSessionId"
    WHERE w."playbackId" IS NOT NULL AND w."createdAt" >= $1::date AND w."createdAt" < $1::date + 1 GROUP BY 1`, day);
  const st = { plays: 0, done: 0, fast: 0, ms: 0 };
  for (const r of sh) {
    add("shorts", r.v, "playbacks", r.plays);
    add("shorts", r.v, "watch_completion", r.done, r.plays);
    add("shorts", r.v, "fast_skip_rate", r.fast, r.plays);
    add("shorts", r.v, "avg_watch_ms", r.ms, r.plays);
    st.plays += r.plays; st.done += r.done; st.fast += r.fast; st.ms += r.ms;
  }
  add("shorts", "all", "playbacks", st.plays);
  add("shorts", "all", "watch_completion", st.done, st.plays);
  add("shorts", "all", "fast_skip_rate", st.fast, st.plays);
  add("shorts", "all", "avg_watch_ms", st.ms, st.plays);

  // ── Active users and retention (cohort = first ever active day)
  const act = await prisma.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM "UserActiveDay" WHERE day = $1::date`, day);
  add("all", "all", "active_users", act[0]?.n ?? 0);
  for (const d of [1, 7, 30]) {
    const r = await prisma.$queryRawUnsafe<{ cohort: number; back: number }[]>(`
      WITH first AS (SELECT "userId", min(day) AS d0 FROM "UserActiveDay" GROUP BY 1)
      SELECT count(*)::int AS cohort,
        count(*) FILTER (WHERE EXISTS (SELECT 1 FROM "UserActiveDay" a WHERE a."userId" = first."userId" AND a.day = $1::date))::int AS back
      FROM first WHERE d0 = $1::date - ${d}`, day);
    if (r[0]?.cohort) add("all", "all", `retention_d${d}`, r[0].back, r[0].cohort);
  }

  for (const r of rows) {
    await prisma.$executeRaw`
      INSERT INTO "RecDailyMetric" (date, surface, variant, metric, numerator, denominator)
      VALUES (${r.date}::date, ${r.surface}, ${r.variant}, ${r.metric}, ${r.numerator}, ${r.denominator})
      ON CONFLICT (date, surface, variant, metric) DO UPDATE SET numerator = EXCLUDED.numerator, denominator = EXCLUDED.denominator`;
  }
  return rows.length;
}

/** Job entry: rolls up yesterday (UTC) unless a date is given. */
export async function rollupRecMetricsJob(date?: string): Promise<number> {
  const day = date ?? new Date(Date.now() - 24 * 3600_000).toISOString().slice(0, 10);
  const n = await computeDailyMetrics(day);
  console.log(`[rollup-rec-metrics] ${day}: ${n} rows`);
  return n;
}
