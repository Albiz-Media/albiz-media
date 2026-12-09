// Replaces every user's stored follower/following numbers with the REAL counts
// from UserFollow (plan D4). Dry run by default.
//
//   npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/backfill-follow-counts.ts          # report only
//   npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/backfill-follow-counts.ts --apply  # back up, then overwrite
//
// Refuses to touch a non-local database unless ALLOW_REMOTE=1 is set on purpose.
// Old values are first copied to "UserCountBackup" (only the first time per user),
// so a restore is: UPDATE "User" u SET followers = b."followers", ... FROM "UserCountBackup" b WHERE b."userId" = u.id.
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const url = process.env.DIRECT_URL || process.env.DATABASE_URL || "";
const host = url.replace(/^[a-z]+:\/\/[^@]*@/, "").split(/[/?]/)[0].split(":")[0];
const local = host === "localhost" || host === "127.0.0.1";
if (!local && process.env.ALLOW_REMOTE !== "1") {
  console.error(`Refusing to run: database host is "${host}", not localhost. Set ALLOW_REMOTE=1 only if you really mean it.`);
  process.exit(1);
}
const apply = process.argv.includes("--apply");
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

// Same display style as the app: 999, 1.2k, 3.4M
const fmt = (col: string) => `CASE
  WHEN ${col} >= 1000000 THEN regexp_replace(to_char(${col} / 1000000.0, 'FM999990.0'), '\.0$', '') || 'M'
  WHEN ${col} >= 1000    THEN regexp_replace(to_char(${col} / 1000.0,    'FM999990.0'), '\.0$', '') || 'k'
  ELSE ${col}::text END`;

(async () => {
  console.log(`database: ${host} (${local ? "local" : "REMOTE"}) | mode: ${apply ? "APPLY" : "dry run"}`);
  const rows = await prisma.$queryRawUnsafe<any[]>(`
    SELECT u.id, u.handle, u.followers AS shown, u."followersCount" AS stored,
           COALESCE(f.c,0)::int AS real_followers,
           u."followingCount" AS shown_following, u."followingCountInt" AS stored_following,
           COALESCE(g.c,0)::int AS real_following
    FROM "User" u
    LEFT JOIN (SELECT "followingId" id, count(*) c FROM "UserFollow" GROUP BY 1) f ON f.id = u.id
    LEFT JOIN (SELECT "followerId"  id, count(*) c FROM "UserFollow" GROUP BY 1) g ON g.id = u.id
    ORDER BY u.id`);
  const changes = rows.filter(r => r.stored !== r.real_followers || String(r.shown) !== String(r.real_followers)
    || r.stored_following !== r.real_following || String(r.shown_following) !== String(r.real_following));
  console.log(`users: ${rows.length} | will change: ${changes.length}`);
  console.table(changes.slice(0, 40).map(r => ({
    id: r.id, handle: r.handle,
    followers: `${r.shown} -> ${r.real_followers}`, following: `${r.shown_following} -> ${r.real_following}`,
  })));
  if (!apply) { console.log("Dry run: nothing changed. Re-run with --apply to back up and overwrite."); return; }

  const backed = await prisma.$executeRawUnsafe(`
    INSERT INTO "UserCountBackup" ("userId","followers","followersCount","followingCount","followingCountInt")
    SELECT id, followers, "followersCount", "followingCount", "followingCountInt" FROM "User"
    ON CONFLICT ("userId") DO NOTHING`);
  const updated = await prisma.$executeRawUnsafe(`
    UPDATE "User" u SET
      "followersCount"    = c.fr,
      followers           = ${fmt("c.fr")},
      "followingCountInt" = c.fg,
      "followingCount"    = ${fmt("c.fg")}
    FROM (
      SELECT u2.id,
        (SELECT count(*) FROM "UserFollow" WHERE "followingId" = u2.id)::int AS fr,
        (SELECT count(*) FROM "UserFollow" WHERE "followerId"  = u2.id)::int AS fg
      FROM "User" u2
    ) c WHERE c.id = u.id`);
  console.log(`backup rows added: ${backed} | users recounted: ${updated}`);
})().catch(e => { console.error(e.message); process.exit(1); }).finally(() => prisma.$disconnect());
