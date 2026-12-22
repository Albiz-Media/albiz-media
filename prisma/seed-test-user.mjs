import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt);

const ROLES = {
  ADMIN: { email: "admin-test@albizmedia.test", handle: "admintest", name: "Admin Test User" },
  NORMAL: { email: "normal-test@albizmedia.test", handle: "normaltest", name: "Normal Test User" },
  CIRCLE: { email: "circle-test@albizmedia.test", handle: "circletest", name: "Circle Test User" },
  AUTHOR: { email: "author-test@albizmedia.test", handle: "authortest", name: "Author Test User" },
  EDITOR: { email: "editor-test@albizmedia.test", handle: "editortest", name: "Editor Test User" },
  UPLOADER: { email: "uploader-test@albizmedia.test", handle: "uploadertest", name: "Uploader Test User" },
};

const role = process.env.TEST_USER_ROLE ?? "NORMAL";
const profile = ROLES[role];
if (!profile) {
  throw new Error(`Unknown TEST_USER_ROLE "${role}". Expected one of: ${Object.keys(ROLES).join(", ")}`);
}
const { email, handle, name } = profile;
const password = process.env.TEST_USER_PASSWORD;
const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL;

if (!password) {
  throw new Error("Set TEST_USER_PASSWORD before running the local test-user seed.");
}

if (!connectionString) {
  throw new Error("Set DIRECT_URL or DATABASE_URL to your local development database.");
}

const databaseHost = new URL(connectionString).hostname;
if (!new Set(["localhost", "127.0.0.1", "::1"]).has(databaseHost)) {
  throw new Error(`Refusing to seed a non-local database (${databaseHost}).`);
}

if (process.env.NODE_ENV === "production") {
  throw new Error("Refusing to create a test user when NODE_ENV=production.");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

async function hashPassword(value) {
  const salt = randomBytes(16).toString("hex");
  const hash = await scryptAsync(value, salt, 64);
  return `${Buffer.from(hash).toString("hex")}.${salt}`;
}

async function main() {
  // Earlier local seed data may have inserted explicit User IDs without
  // advancing PostgreSQL's serial sequence. Bring it up to MAX(id) first.
  await prisma.$queryRaw`
    SELECT setval(
      pg_get_serial_sequence('"User"', 'id'),
      COALESCE(MAX(id), 1),
      MAX(id) IS NOT NULL
    )
    FROM "User"
  `;

  const existingByHandle = await prisma.user.findUnique({ where: { handle } });
  if (existingByHandle && existingByHandle.email !== email) {
    throw new Error(`The test handle @${handle} already belongs to another account.`);
  }

  const existingByEmail = await prisma.user.findUnique({ where: { email } });
  if (existingByEmail && existingByEmail.handle !== handle) {
    throw new Error("The test email already belongs to a non-test account; refusing to change it.");
  }

  const hashedPassword = await hashPassword(password);
  const user = await prisma.user.upsert({
    where: { email },
    create: {
      name,
      handle,
      email,
      password: hashedPassword,
      title: "Test Account",
      avatar: "",
      role,
      emailVerified: new Date(),
    },
    update: {
      name,
      password: hashedPassword,
      role,
      emailVerified: new Date(),
      banned: false,
      deactivatedAt: null,
      reactivationDate: null,
      twoFactorEnabled: false,
    },
    select: { id: true, email: true, handle: true, role: true },
  });

  console.log("Local test user is ready:");
  console.log(`  Email: ${user.email}`);
  console.log(`  Handle: @${user.handle}`);
  console.log(`  Role: ${user.role}`);
  console.log("  Email verification: complete");
}

main()
  .catch((error) => {
    console.error("Could not seed the local test user:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
