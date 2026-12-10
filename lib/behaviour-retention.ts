// Retention for the NEW behaviour tables (plan D11 / Q5). Deliberately does NOT prune
// PostEngagement / ShortWatchEvent / PostImpression: ranking history still reads them and
// the affinity aggregates (Phase 6) must exist first ("aggregate before pruning").
import { prisma } from "@/lib/prisma";

export async function pruneBehaviourEventsJob(): Promise<{ searches: number; visits: number; counters: number }> {
  const searches = await prisma.$executeRaw`DELETE FROM "UserActivityEvent" WHERE id IN (SELECT id FROM "UserActivityEvent" WHERE type = 'search' AND "createdAt" < NOW() - INTERVAL '30 days' LIMIT 50000)`;
  const visits = await prisma.$executeRaw`DELETE FROM "UserActivityEvent" WHERE id IN (SELECT id FROM "UserActivityEvent" WHERE type <> 'search' AND "createdAt" < NOW() - INTERVAL '90 days' LIMIT 50000)`;
  const counters = await prisma.$executeRaw`DELETE FROM "UserEventDailyCount" WHERE day < CURRENT_DATE - 7`;
  if (searches || visits || counters) console.log(`[prune-behaviour-events] searches=${searches} visits=${visits} counters=${counters}`);
  return { searches, visits, counters };
}
