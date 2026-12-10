// Replaces every post's stored likes / comments / shares with the REAL counts
// (plan D3). Dry run by default.
//
//   npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/backfill-post-counts.ts          # report only
//   npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/backfill-post-counts.ts --apply  # back up, then overwrite
//
// - likes    = rows in PostLike            (string + integer)
// - comments = rows in PostComment         (string + integer; replies count, as before)
// - shares   = rows in PostShareEvent      (string = all shares, public count;
//              sharesCount = signed-in shares only, the ranking counter)
// VIEWS ARE NOT TOUCHED: old PostImpression rows meant "served", not "viewed".
// Refuses a non-local database unless ALLOW_REMOTE=1. Old values go to "PostCountBackup" first.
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

const fmt = (col: string) => `CASE
  WHEN ${col} >= 1000000 THEN regexp_replace(to_char(${col} / 1000000.0, 'FM999990.0'), '\.0$', '') || 'M'
  WHEN ${col} >= 1000    THEN regexp_replace(to_char(${col} / 1000.0,    'FM999990.0'), '\.0$', '') || 'k'
  ELSE ${col}::text END`;

const REAL = `
  SELECT p.id,
    (SELECT count(*) FROM "PostLike"       WHERE "postId" = p.id)::int AS lk,
    (SELECT count(*) FROM "PostComment"    WHERE "postId" = p.id)::int AS cm,
    (SELECT count(*) FROM "PostShareEvent" WHERE "postId" = p.id)::int AS sh,
    (SELECT count(*) FROM "PostShareEvent" WHERE "postId" = p.id AND "userId" IS NOT NULL)::int AS sh_in
  FROM "Post" p`;

(async () => {
  console.log(`database: ${host} (${local ? "local" : "REMOTE"}) | mode: ${apply ? "APPLY" : "dry run"}`);
  const rows = await prisma.$queryRawUnsafe<any[]>(`
    SELECT p.id, p.likes, p."likesCount", p.comments, p."commentsCount", p.shares, p."sharesCount", r.lk, r.cm, r.sh, r.sh_in
    FROM "Post" p JOIN (${REAL}) r ON r.id = p.id ORDER BY p.id`);
  const differs = (r: any) => String(r.likes) !== String(r.lk) || r.likesCount !== r.lk
    || String(r.comments) !== String(r.cm) || r.commentsCount !== r.cm
    || String(r.shares) !== String(r.sh) || r.sharesCount !== r.sh_in;
  const changes = rows.filter(differs);
  console.log(`posts: ${rows.length} | will change: ${changes.length}`);
  console.table(changes.slice(0, 30).map(r => ({
    id: r.id, likes: `${r.likes} -> ${r.lk}`, comments: `${r.comments} -> ${r.cm}`, shares: `${r.shares} -> ${r.sh} (ranking ${r.sh_in})`,
  })));
  if (!apply) { console.log("Dry run: nothing changed. Re-run with --apply to back up and overwrite."); return; }

  const backed = await prisma.$executeRawUnsafe(`
    INSERT INTO "PostCountBackup" ("postId","likes","likesCount","comments","commentsCount","shares","sharesCount")
    SELECT id, likes, "likesCount", comments, "commentsCount", shares, "sharesCount" FROM "Post"
    ON CONFLICT ("postId") DO NOTHING`);
  const updated = await prisma.$executeRawUnsafe(`
    UPDATE "Post" p SET
      likes = ${fmt("r.lk")}, "likesCount" = r.lk,
      comments = ${fmt("r.cm")}, "commentsCount" = r.cm,
      shares = ${fmt("r.sh")}, "sharesCount" = r.sh_in
    FROM (${REAL}) r WHERE r.id = p.id`);
  console.log(`backup rows added: ${backed} | posts recounted: ${updated}`);
})().catch(e => { console.error(e.message); process.exit(1); }).finally(() => prisma.$disconnect());
