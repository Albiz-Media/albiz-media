import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// Refuses to run unless pointed at the disposable test database.
const d = /albiz_test/.test(process.env.DATABASE_URL || "") ? describe : describe.skip;

d("emailed codes (real Postgres)", () => {
  let prisma: any, codes: typeof import("./codes"), accounts: typeof import("../services/accounts");
  let userId: number;
  const stamp = Date.now();
  const mixed = `Codes_${stamp}@X.test`;

  beforeAll(async () => {
    process.env.AUTH_CODE_SECRET = "test-secret";
    ({ prisma } = await import("@/lib/prisma"));
    codes = await import("./codes");
    accounts = await import("../services/accounts");
    const user = await prisma.user.create({
      data: { name: "Codes", handle: `codes${stamp}`, email: mixed, password: "x", title: "", avatar: "" },
    });
    userId = user.id;
  });
  afterAll(async () => {
    if (prisma) { await prisma.user.delete({ where: { id: userId } }).catch(() => {}); await prisma.$disconnect(); }
  });
  beforeEach(() => codes.clearCodes(userId));

  const issue = () => codes.issueCode(userId, "TWO_FACTOR_SIGN_IN");
  const check = (code: string, consume = true) => codes.checkCode(userId, "TWO_FACTOR_SIGN_IN", code, { consume });
  const wrongFor = (code: string) => (code === "000000" ? "111111" : "000000");

  it("stores a hash, never the code", async () => {
    const code = await issue();
    const row = await prisma.authCode.findFirst({ where: { userId } });
    expect(code).toMatch(/^\d{6}$/);
    expect(row.codeHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("works once", async () => {
    const code = await issue();
    expect(await check(code)).toBe(true);
    expect(await check(code)).toBe(false);
  });

  it("can be checked without being used up, and that costs no guess", async () => {
    const code = await issue();
    for (let i = 0; i < 8; i++) expect(await check(code, false)).toBe(true);
    for (let i = 0; i < 4; i++) expect(await check(wrongFor(code), false)).toBe(false);
    expect(await check(code, false)).toBe(true);
    expect(await check(code)).toBe(true);
  });

  it("dies after 5 wrong guesses, even when they arrive together", async () => {
    const code = await issue();
    const results = await Promise.all(Array.from({ length: 20 }, () => check(wrongFor(code))));
    expect(results).not.toContain(true);
    expect(await check(code)).toBe(false);
  });

  it("lets only one of two parallel requests use it", async () => {
    const code = await issue();
    expect((await Promise.all([check(code), check(code)])).filter(Boolean)).toHaveLength(1);
  });

  it("expires, and a new code replaces the old one", async () => {
    const first = await issue();
    await prisma.authCode.updateMany({ where: { userId }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await check(first)).toBe(false);
    const second = await issue();
    if (second !== first) expect(await check(first)).toBe(false);
    expect(await check(second)).toBe(true);
  });

  it("is only good for the purpose it was sent for", async () => {
    const code = await issue();
    expect(await codes.checkCode(userId, "TWO_FACTOR_ENABLE", code, { consume: true })).toBe(false);
  });

  it("finds an account whatever the capitals, without treating _ as a wildcard", async () => {
    expect((await accounts.findUserByEmail(`  ${mixed.toLowerCase()} `))?.email).toBe(mixed);
    expect(await accounts.findUserByEmail(mixed.replace("_", "z"))).toBeNull();
  });
});
