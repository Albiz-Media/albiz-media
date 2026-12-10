// LOCAL ONLY: one published story for each CIRCLE/AUTHOR test user.
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
const url = process.env.DIRECT_URL || process.env.DATABASE_URL || "";
const host = url.replace(/^[a-z]+:\/\/[^@]*@/, "").split(/[/?]/)[0].split(":")[0];
if (host !== "localhost" && host !== "127.0.0.1") { console.error("not localhost"); process.exit(1); }
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
(async () => {
  for (const handle of ["daniel.okafor.test", "mei.tanaka.test"]) {
    const u = await prisma.user.findUnique({ where: { handle } });
    if (!u) continue;
    const has = await prisma.story.findFirst({ where: { userId: u.id, textOverlay: "phase1test" } });
    if (has) continue;
    await prisma.story.create({ data: {
      userId: u.id, imageUrl: "https://example.com/p1.jpg", textOverlay: "phase1test",
      status: "published", visibility: "public", expiresAt: new Date(Date.now() + 20 * 3600_000),
    } as any });
    console.log("story for", handle);
  }
})().catch(e => { console.error(e.message); process.exit(1); }).finally(() => prisma.$disconnect());
