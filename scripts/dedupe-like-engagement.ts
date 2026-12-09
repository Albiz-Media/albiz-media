// Removes duplicate 'like' rows in PostEngagement (D6) and rows whose PostLike no longer exists.
//   ts-node scripts/dedupe-like-engagement.ts [--apply]
// Keeps the earliest like row per (userId, postId). Dry run by default.
// Refuses a non-local database unless ALLOW_REMOTE=1.
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
const url = process.env.DIRECT_URL || process.env.DATABASE_URL || "";
const host = url.replace(/^[a-z]+:\/\/[^@]*@/, "").split(/[/?]/)[0].split(":")[0];
const local = host === "localhost" || host === "127.0.0.1";
if (!local && process.env.ALLOW_REMOTE !== "1") { console.error(`Refusing: host "${host}" is not localhost. Set ALLOW_REMOTE=1 only if you mean it.`); process.exit(1); }
const apply = process.argv.includes("--apply");
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
const DUP = `id IN (SELECT id FROM (SELECT id, row_number() OVER (PARTITION BY "userId","postId" ORDER BY id) rn FROM "PostEngagement" WHERE action='like') t WHERE rn > 1)`;
const ORPHAN = `action='like' AND NOT EXISTS (SELECT 1 FROM "PostLike" l WHERE l."postId"="PostEngagement"."postId" AND l."userId"="PostEngagement"."userId")`;
(async () => {
  console.log(`database: ${host} | mode: ${apply ? "APPLY" : "dry run"}`);
  const [d] = await prisma.$queryRawUnsafe<any[]>(`SELECT count(*)::int n FROM "PostEngagement" WHERE ${DUP}`);
  const [o] = await prisma.$queryRawUnsafe<any[]>(`SELECT count(*)::int n FROM "PostEngagement" WHERE ${ORPHAN}`);
  console.log(`duplicate like rows: ${d.n} | like rows with no matching PostLike: ${o.n}`);
  if (!apply) return console.log("Dry run: nothing changed.");
  await prisma.$executeRawUnsafe(`DELETE FROM "PostEngagement" WHERE ${DUP}`);
  await prisma.$executeRawUnsafe(`DELETE FROM "PostEngagement" WHERE ${ORPHAN}`);
  console.log("Applied.");
})().catch(e => { console.error(e.message); process.exit(1); }).finally(() => prisma.$disconnect());
