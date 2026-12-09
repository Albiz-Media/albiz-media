// Adds a few clearly-labelled TEST users (+ a hashtag post each for the
// Circle/Author ones) to the LOCAL database for manual Phase 1 testing.
// Idempotent (keyed on email). Refuses to run against anything but localhost.
// Run: npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/seed-test-users.ts
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "../app/lib/auth-crypto";

const url = process.env.DIRECT_URL || process.env.DATABASE_URL || "";
const host = url.replace(/^[a-z]+:\/\/[^@]*@/, "").split(/[/?]/)[0].split(":")[0];
if (host !== "localhost" && host !== "127.0.0.1") {
  console.error(`Refusing to run: database host is "${host}", not localhost.`);
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
const PASSWORD = "Test@12345";

const USERS = [
  { name: "Priya Sharma",    handle: "priya.sharma.test",    email: "priya.sharma.test@albiz-test.local",    role: "NORMAL", title: "Product Designer", countryCode: "IN" },
  { name: "Daniel Okafor",   handle: "daniel.okafor.test",   email: "daniel.okafor.test@albiz-test.local",   role: "CIRCLE", title: "Startup Founder",  countryCode: "IN" },
  { name: "Mei Tanaka",      handle: "mei.tanaka.test",      email: "mei.tanaka.test@albiz-test.local",      role: "AUTHOR", title: "Tech Writer",      countryCode: "JP" },
  { name: "Lucas Fernandez", handle: "lucas.fernandez.test", email: "lucas.fernandez.test@albiz-test.local", role: "NORMAL", title: "Photographer",     countryCode: "US" },
] as const;

async function main() {
  const hash = await hashPassword(PASSWORD);
  for (const u of USERS) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: {
        name: u.name, handle: u.handle, email: u.email, password: hash,
        title: u.title, avatar: "", role: u.role as any, countryCode: u.countryCode,
        emailVerified: new Date(), canPost: true, joinedDate: "Dec 2026",
      },
    });
    if (u.role !== "NORMAL") {
      const exists = await prisma.post.findFirst({ where: { userId: user.id, tags: { has: "phase1test" } } });
      if (!exists) {
        await prisma.post.create({
          data: {
            userId: user.id, type: "POST", date: new Date().toISOString().slice(0, 10),
            content: `Hello from ${u.name} #phase1test`, tags: ["phase1test"], status: "published",
          },
        });
      }
    }
    console.log(`ok  ${u.name}  (${u.role})  ${u.email}`);
  }
  console.log(`\nPassword for all: ${PASSWORD}`);
}

main().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
