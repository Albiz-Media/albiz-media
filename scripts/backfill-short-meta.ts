// Fills BLANK Short interest/geo fields and recounts Short likes/comments (plan D7/D9).
//   ts-node scripts/backfill-short-meta.ts          # dry run
//   ts-node scripts/backfill-short-meta.ts --apply
// Only empty `tags` / null `countryCode` are filled (never overwrites a value).
// likes/comments are recounted from ShortLike/ShortComment. Views untouched.
// Refuses a non-local database unless ALLOW_REMOTE=1.
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { extractTags, normalizeCountry } from "../lib/short-meta";

const url = process.env.DIRECT_URL || process.env.DATABASE_URL || "";
const host = url.replace(/^[a-z]+:\/\/[^@]*@/, "").split(/[/?]/)[0].split(":")[0];
const local = host === "localhost" || host === "127.0.0.1";
if (!local && process.env.ALLOW_REMOTE !== "1") {
  console.error(`Refusing to run: database host is "${host}", not localhost. Set ALLOW_REMOTE=1 only if you really mean it.`);
  process.exit(1);
}
const apply = process.argv.includes("--apply");
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

(async () => {
  console.log(`database: ${host} (${local ? "local" : "REMOTE"}) | mode: ${apply ? "APPLY" : "dry run"}`);
  const rows = await prisma.$queryRawUnsafe<any[]>(`
    SELECT s.id, s.title, s.description, s.tags, s."countryCode", s.likes, s.comments, u."countryCode" AS ucc,
      (SELECT count(*) FROM "ShortLike" WHERE "shortId"=s.id)::int AS lk,
      (SELECT count(*) FROM "ShortComment" WHERE "shortId"=s.id)::int AS cm
    FROM "Short" s JOIN "User" u ON u.id = s."userId" ORDER BY s.id`);
  let tagsN = 0, ccN = 0, cntN = 0;
  for (const r of rows) {
    const newTags = (r.tags?.length ? null : extractTags(r.title, r.description));
    const newCc = r.countryCode ? null : normalizeCountry(r.ucc);
    const fixCnt = r.likes !== r.lk || r.comments !== r.cm;
    if (newTags?.length) tagsN++;
    if (newCc) ccN++;
    if (fixCnt) cntN++;
    if (!apply) continue;
    if (newTags?.length) await prisma.$executeRaw`UPDATE "Short" SET tags = ${newTags} WHERE id = ${r.id}`;
    if (newCc) await prisma.$executeRaw`UPDATE "Short" SET "countryCode" = ${newCc} WHERE id = ${r.id}`;
    if (fixCnt) await prisma.$executeRaw`UPDATE "Short" SET likes = ${r.lk}, comments = ${r.cm} WHERE id = ${r.id}`;
  }
  console.log(`shorts: ${rows.length} | tags to fill: ${tagsN} | country to fill: ${ccN} | counters to fix: ${cntN}`);
  console.log(apply ? "Applied." : "Dry run: nothing changed. Re-run with --apply.");
})().catch(e => { console.error(e.message); process.exit(1); }).finally(() => prisma.$disconnect());
