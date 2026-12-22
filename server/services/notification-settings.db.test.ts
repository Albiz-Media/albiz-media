import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Refuses to run unless pointed at the disposable test database.
const d = /albiz_test/.test(process.env.DATABASE_URL || "") ? describe : describe.skip;

d("saving notification switches keeps the rest of the stored settings (bug 53, real Postgres)", () => {
  let prisma: any, settings: typeof import("./notification-settings");
  const stamp = Date.now();
  let counter = 0;
  const made: number[] = [];

  beforeAll(async () => {
    // Several connections, so the saves below really run at the same moment.
    process.env.DB_POOL_MAX = "8";
    ({ prisma } = await import("@/lib/prisma"));
    settings = await import("./notification-settings");
  });
  afterAll(async () => {
    if (!prisma) return;
    await prisma.user.deleteMany({ where: { id: { in: made } } });
    await prisma.$disconnect();
  });

  async function makeUser(notificationPrefs?: unknown) {
    const n = ++counter;
    const user = await prisma.user.create({
      data: {
        name: "Test Person", handle: `ns${stamp}${n}`, email: `ns${n}_${stamp}@x.test`, password: "", title: "", avatar: "",
        ...(notificationPrefs === undefined ? {} : { notificationPrefs }),
      },
    });
    made.push(user.id);
    return user;
  }
  const stored = async (id: number) => (await prisma.user.findUnique({ where: { id } })).notificationPrefs;

  it("keeps language, time zone, currency and any other key", async () => {
    const user = await makeUser({
      language: "ar", timeZone: "Asia/Dubai", currency: "AED", future: { a: 1 },
      push: { posts: false }, email: { marketing: false },
    });

    const answer = await settings.updateNotificationSettings(user.id, { push: { likes: false } });

    expect(await stored(user.id)).toEqual({
      language: "ar", timeZone: "Asia/Dubai", currency: "AED", future: { a: 1 },
      push: { posts: false, likes: false }, email: { marketing: false },
    });
    expect(answer).toEqual(settings.mergeSettings(await stored(user.id)));
    expect(answer.push).toMatchObject({ posts: false, likes: false, comments: true });
    expect(answer.email.marketing).toBe(false);
  });

  it("changes only the switches that were sent", async () => {
    const user = await makeUser({ push: { posts: false, likes: false }, email: { follows: false, marketing: true } });

    await settings.updateNotificationSettings(user.id, { push: { posts: true }, email: { marketing: false } });

    expect(await stored(user.id)).toEqual({
      push: { posts: true, likes: false },
      email: { follows: false, marketing: false },
    });
  });

  it("starts from nothing when there is no stored value or it is not an object", async () => {
    for (const start of [undefined, [1, 2], "text", 7, { push: [true], email: "x" }]) {
      const user = await makeUser(start);
      await settings.updateNotificationSettings(user.id, { email: { posts: true } });
      expect(await stored(user.id)).toEqual({ push: {}, email: { posts: true } });
    }
  });

  it("keeps both of two saves made at the same moment", async () => {
    const user = await makeUser({ language: "fr" });
    const pushKeys = ["posts", "stories", "comments", "likes"] as const;
    const emailKeys = ["follows", "mentions", "circleUpdates", "marketing"] as const;

    await Promise.all([
      ...pushKeys.map((key) => settings.updateNotificationSettings(user.id, { push: { [key]: false } })),
      ...emailKeys.map((key) => settings.updateNotificationSettings(user.id, { email: { [key]: false } })),
    ]);

    expect(await stored(user.id)).toEqual({
      language: "fr",
      push: Object.fromEntries(pushKeys.map((key) => [key, false])),
      email: Object.fromEntries(emailKeys.map((key) => [key, false])),
    });
  });

  it("fails for an account that does not exist", async () => {
    await expect(settings.updateNotificationSettings(2_000_000_000, { push: { likes: true } })).rejects.toThrow(/not found/);
  });
});
