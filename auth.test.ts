import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({
  config: null as any,
  findUnique: vi.fn(),
  update: vi.fn(),
  verifyToken: vi.fn(),
  sendEmail: vi.fn(),
}));
vi.mock("@/app/lib/email", () => ({ sendEmail: h.sendEmail }));
vi.mock("@/app/lib/email-templates", () => ({ twoFactorCodeTemplate: ({ code }: any) => ({ subject: "s", html: code }) }));
vi.mock("next-auth", () => ({
  CredentialsSignin: class extends Error {
    code = "credentials";
  },
  default: (config: any) => {
    h.config = config;
    return { handlers: {}, auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() };
  },
}));
vi.mock("next-auth/providers/credentials", () => ({ default: (options: any) => options }));
vi.mock("@/auth.config", () => ({ authConfig: { callbacks: {} } }));
vi.mock("./auth.config", () => ({ authConfig: { callbacks: {} } }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: h.findUnique, update: h.update } } }));
vi.mock("@/app/lib/auth-crypto", () => ({
  comparePassword: async (given: string, stored: string) => given === stored,
  verifyAutoLoginToken: () => 1,
}));
vi.mock("@/lib/firebase-admin", () => ({ verifyFirebaseIdToken: h.verifyToken }));
vi.mock("@/lib/blob-storage", () => ({ blobStorageService: {} }));
vi.mock("@/lib/redis", () => ({ getRedis: () => null }));

import "./auth";

const authorize = h.config.providers[1].authorize;

let nextId = 0;
let user: any;
let ip: string;

const request = () => new Request("https://app.test", { headers: { "x-forwarded-for": ip } });
const signIn = (password: string, twoFactorCode?: string, email = user.email) =>
  authorize({ email, password, twoFactorCode }, request());
const times = async (n: number, fn: () => Promise<unknown>) => {
  for (let i = 0; i < n; i++) await fn();
};

describe("sign-in attempt limits", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // A fresh account and address per test, so counters do not carry over
    nextId += 1;
    ip = `10.0.0.${nextId}`;
    user = {
      id: nextId,
      email: `user${nextId}@test.dev`,
      password: "right-password",
      emailVerified: new Date(),
      banned: false,
      twoFactorEnabled: false,
    };
    h.findUnique.mockImplementation(async () => user);
    h.update.mockImplementation(async ({ data }: any) => Object.assign(user, data));
  });

  it("never limits correct sign-ins", async () => {
    await times(50, async () => expect(await signIn("right-password")).toMatchObject({ id: String(user.id) }));
  });

  it("allows the right password after 9 wrong ones, and resets the count", async () => {
    await times(9, () => signIn("nope"));
    expect(await signIn("right-password")).not.toBeNull();
    await times(9, () => signIn("nope"));
    expect(await signIn("right-password")).not.toBeNull();
  });

  it("blocks the account after 10 wrong passwords, then lifts the block after 15 minutes", async () => {
    vi.useFakeTimers();
    await times(10, () => signIn("nope"));
    expect(await signIn("right-password")).toBeNull();
    vi.advanceTimersByTime(15 * 60_000 + 1);
    expect(await signIn("right-password")).not.toBeNull();
    vi.useRealTimers();
  });

  it("blocks an address after 30 wrong passwords across different emails", async () => {
    for (let i = 0; i < 30; i++) await signIn("nope", undefined, `other${i}@test.dev`);
    expect(await signIn("right-password")).toBeNull();
    ip = "10.9.9.9";
    expect(await signIn("right-password")).not.toBeNull();
  });

  const withCode = () =>
    Object.assign(user, {
      twoFactorEnabled: true,
      twoFactorEmailCode: "123456",
      twoFactorEmailCodeExpiry: new Date(Date.now() + 10 * 60_000),
    });

  it("still asks for a code, and accepts the right one after 4 wrong guesses", async () => {
    withCode();
    await expect(signIn("right-password")).rejects.toThrow("2FA_REQUIRED");
    await times(4, () => expect(signIn("right-password", "000000")).rejects.toThrow("2FA_INVALID"));
    expect(await signIn("right-password", "123456")).not.toBeNull();
  });

  it("cancels the code after 5 wrong guesses, and a new code works", async () => {
    withCode();
    await times(5, () => expect(signIn("right-password", "000000")).rejects.toThrow("2FA_INVALID"));
    expect(user.twoFactorEmailCode).toBeNull();
    await expect(signIn("right-password", "123456")).rejects.toThrow("2FA_INVALID");

    withCode();
    user.twoFactorEmailCodeExpiry = new Date(Date.now() + 11 * 60_000);
    expect(await signIn("right-password", "123456")).not.toBeNull();
  });

  it("leaves automatic sign-in after email verification unlimited", async () => {
    await times(10, () => signIn("nope"));
    expect(await authorize({ autoLoginToken: "t" }, request())).not.toBeNull();
  });
});

describe("Google / Apple sign-in", () => {
  const firebaseSignIn = h.config.providers[0].authorize;
  const account = { id: 7, email: "member@test.dev", avatar: "a.png", banned: false };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    h.findUnique.mockResolvedValue(account);
  });

  it("signs in a verified email as before", async () => {
    h.verifyToken.mockResolvedValue({ email: account.email, email_verified: true });
    expect(await firebaseSignIn({ idToken: "t" })).toMatchObject({ id: "7" });
  });

  it.each([
    ["not verified", { email: "member@test.dev", email_verified: false }],
    ["missing", { email: undefined, email_verified: true }],
  ])("refuses before touching any account when the email is %s", async (_label, firebaseUser) => {
    h.verifyToken.mockResolvedValue(firebaseUser);
    expect(await firebaseSignIn({ idToken: "t" })).toBeNull();
    expect(h.findUnique).not.toHaveBeenCalled();
  });
});

describe("Google / Apple sign-in with two-factor on", () => {
  const firebaseSignIn = h.config.providers[0].authorize;
  let account: any;
  let nextAccountId = 500;

  beforeEach(() => {
    vi.clearAllMocks();
    account = { id: nextAccountId++, name: "M", email: "m@test.dev", avatar: "a", banned: false, twoFactorEnabled: true };
    h.verifyToken.mockResolvedValue({ email: account.email, email_verified: true });
    h.findUnique.mockImplementation(async () => account);
    h.update.mockImplementation(async ({ data }: any) => Object.assign(account, data));
  });

  const refusal = (code?: string) =>
    firebaseSignIn({ idToken: "t", twoFactorCode: code }).then(
      () => "signed in",
      (e: any) => e.code,
    );

  it("emails a code instead of signing in, then accepts it once", async () => {
    expect(await refusal()).toBe("2fa_required");
    expect(h.sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: account.email }));
    const code = account.twoFactorEmailCode;
    expect(code).toMatch(/^\d{6}$/);
    expect(await refusal(code)).toBe("signed in");
    expect(await refusal(code)).toBe("2fa_invalid");
  });

  it("refuses a wrong code and cancels it after 5 guesses", async () => {
    await refusal();
    const code = account.twoFactorEmailCode;
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) expect(await refusal(wrong)).toBe("2fa_invalid");
    expect(await refusal(code)).toBe("2fa_invalid");
  });

  it("limits how often a code can be sent", async () => {
    for (let i = 0; i < 3; i++) expect(await refusal()).toBe("2fa_required");
    expect(await refusal()).toBe("2fa_send_limit");
    expect(h.sendEmail).toHaveBeenCalledTimes(3);
  });
});
