import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { prisma } from "@/lib/prisma";
import { comparePassword, verifyAutoLoginToken } from "@/app/lib/auth-crypto";
import { verifyFirebaseIdToken } from "@/lib/firebase-admin";
import { authConfig } from "./auth.config";
import { blobStorageService } from "@/lib/blob-storage";
import { randomInt } from "crypto";
import { extractIp } from "@/lib/extract-ip";
import { countAttempt, undoAttempt, clearAttempts } from "@/lib/login-throttle";
import { rateLimit } from "@/lib/rate-limit";
import { sendEmail } from "@/app/lib/email";
import { twoFactorCodeTemplate } from "@/app/lib/email-templates";

// Limits on wrong guesses. Correct sign-ins are never counted.
const PASSWORD_WINDOW_MS = 15 * 60_000;
const MAX_PASSWORD_FAILURES_PER_EMAIL = 10;
const MAX_PASSWORD_FAILURES_PER_IP = 30;
const CODE_LIFETIME_MS = 10 * 60_000;
const MAX_WRONG_CODES = 5;

/** A refusal the browser can tell apart: `code` is returned by signIn(). */
class SignInRefused extends CredentialsSignin {
  constructor(code: "2fa_required" | "2fa_invalid" | "2fa_send_limit") {
    super();
    this.code = code;
  }
}

/** Checks an emailed two-factor code and uses it up. Wrong guesses are limited. */
async function consumeTwoFactorCode(
  user: { id: number; twoFactorEmailCode: string | null; twoFactorEmailCodeExpiry: Date | null },
  submitted: string,
): Promise<boolean> {
  const expiry = user.twoFactorEmailCodeExpiry;
  if (!user.twoFactorEmailCode || !expiry || expiry < new Date()) return false;

  const clearCode = () =>
    prisma.user.update({
      where: { id: user.id },
      data: { twoFactorEmailCode: null, twoFactorEmailCodeExpiry: null },
    });

  // Keyed on the expiry, so each newly sent code gets a fresh allowance.
  const codeKey = `2fa:${user.id}:${expiry.getTime()}`;
  const guess = await countAttempt(codeKey, CODE_LIFETIME_MS);
  if (guess > MAX_WRONG_CODES || user.twoFactorEmailCode !== String(submitted)) {
    if (guess >= MAX_WRONG_CODES) await clearCode();
    return false;
  }
  await clearAttempts(codeKey);
  await clearCode();
  return true;
}

/** Emails a new code. Shares its send limit with /api/auth/login. */
async function sendTwoFactorCode(user: { id: number; name: string; email: string }): Promise<void> {
  const limit = await rateLimit(`2fa-send:${user.id}`, 3, 10 * 60_000);
  if (!limit.allowed) throw new SignInRefused("2fa_send_limit");

  const code = String(randomInt(100000, 1000000));
  await prisma.user.update({
    where: { id: user.id },
    data: { twoFactorEmailCode: code, twoFactorEmailCodeExpiry: new Date(Date.now() + CODE_LIFETIME_MS) },
  });
  const { subject, html } = twoFactorCodeTemplate({ name: user.name, code });
  await sendEmail({ to: user.email, subject, html, templateKey: "2fa-code" });
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  trustHost: true,
  providers: [
    Credentials({
      id: "firebase",
      name: "Firebase",
      credentials: {
        idToken: { label: "Firebase ID Token", type: "text" },
        twoFactorCode: { label: "2FA Code", type: "text" },
      },
      async authorize(credentials) {
        const idToken = credentials?.idToken as string | undefined;
        if (!idToken) return null;

        let firebaseUser;
        try {
          firebaseUser = await verifyFirebaseIdToken(idToken);
        } catch {
          return null;
        }

        // The account is matched by email, so the address must be proven first.
        if (!firebaseUser.email || !firebaseUser.email_verified) {
          console.warn("[auth/firebase] refused: the email address is missing or not verified");
          return null;
        }

        let dbUser = await prisma.user.findUnique({
          where: { email: firebaseUser.email },
        });

        if (!dbUser) {
          const maxId = await prisma.user.aggregate({ _max: { id: true } });
          const newId = (maxId._max.id ?? 0) + 1;

          const emailName = firebaseUser.email.split("@")[0];
          const baseName = (firebaseUser.name || emailName).toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20);
          let handle = baseName || "user";
          const taken = await prisma.user.findUnique({ where: { handle } });
          if (taken) handle = `${handle}${Date.now() % 10000}`;

          dbUser = await prisma.user.create({
            data: {
              id: newId,
              name: firebaseUser.name || "User",
              email: firebaseUser.email,
              handle,
              password: "",
              title: "",
              avatar: firebaseUser.picture || "",
              emailVerified: firebaseUser.email_verified ? new Date() : null,
            },
          });
        } else {
          if (!dbUser.avatar && firebaseUser.picture) {
            await prisma.user.update({
              where: { id: dbUser.id },
              data: { avatar: firebaseUser.picture },
            });
            dbUser.avatar = firebaseUser.picture;
          }
        }

        if (dbUser.banned) throw new Error("ACCOUNT_BANNED");

        // Same second step as email + password sign-in
        if (dbUser.twoFactorEnabled) {
          const twoFactorCode = credentials?.twoFactorCode as string | undefined;
          if (!twoFactorCode) {
            await sendTwoFactorCode(dbUser);
            throw new SignInRefused("2fa_required");
          }
          if (!(await consumeTwoFactorCode(dbUser, twoFactorCode))) {
            throw new SignInRefused("2fa_invalid");
          }
        }

        if (dbUser.deactivatedAt) {
          await prisma.user.update({
            where: { id: dbUser.id },
            data: { deactivatedAt: null, reactivationDate: null },
          });
        }

        return {
          id: dbUser.id.toString(),
          name: dbUser.name,
          email: dbUser.email,
          image: dbUser.avatar,
          role: dbUser.role,
        };
      },
    }),
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        twoFactorCode: { label: "2FA Code", type: "text" },
        autoLoginToken: { label: "Auto-login Token", type: "text" },
      },
      async authorize(credentials, request) {
        // ── Auto-login path (post-email-verification) ──
        const autoLoginToken = credentials?.autoLoginToken as string | undefined;
        if (autoLoginToken) {
          const userId = verifyAutoLoginToken(autoLoginToken);
          if (!userId) return null;

          const user = await prisma.user.findUnique({ where: { id: userId } });
          if (!user || user.banned || !user.emailVerified) return null;

          if (user.deactivatedAt) {
            await prisma.user.update({
              where: { id: user.id },
              data: { deactivatedAt: null, reactivationDate: null },
            });
          }

          return {
            id: user.id.toString(),
            name: user.name,
            email: user.email,
            image: user.avatar,
            role: user.role,
          };
        }

        // ── Standard email/password path ──
        if (!credentials?.email || !credentials?.password) return null;

        const email = (credentials.email as string).trim().toLowerCase();

        // /api/auth/login has its own limits, but this callback can be called
        // directly, so it needs them too.
        const ip = request ? extractIp(request) : null;
        const ipKey = ip ? `password:ip:${ip}` : null;
        const emailKey = `password:email:${email}`;
        if (ipKey && (await countAttempt(ipKey, PASSWORD_WINDOW_MS)) > MAX_PASSWORD_FAILURES_PER_IP) return null;
        if ((await countAttempt(emailKey, PASSWORD_WINDOW_MS)) > MAX_PASSWORD_FAILURES_PER_EMAIL) return null;

        const user = await prisma.user.findUnique({
          where: { email },
        });
        if (!user) return null;

        const valid = await comparePassword(credentials.password as string, user.password);
        if (!valid) return null;

        await clearAttempts(emailKey);
        if (ipKey) await undoAttempt(ipKey);

        if (user.banned) throw new Error("ACCOUNT_BANNED");
        if (!user.emailVerified) throw new Error("EMAIL_NOT_VERIFIED");

        if (user.twoFactorEnabled) {
          const twoFactorCode = credentials.twoFactorCode as string | undefined;
          if (!twoFactorCode) throw new Error("2FA_REQUIRED");
          if (!(await consumeTwoFactorCode(user, twoFactorCode))) throw new Error("2FA_INVALID");
        }

        if (user.deactivatedAt) {
          await prisma.user.update({
            where: { id: user.id },
            data: { deactivatedAt: null, reactivationDate: null },
          });
        }

        return {
          id: user.id.toString(),
          name: user.name,
          email: user.email,
          image: user.avatar,
          role: user.role,
        };
      },
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    async jwt({ token, user, trigger }: any) {
      if (trigger === "signIn" && user?.id) {
        // Fetch all session-relevant fields once at sign-in and store them in the JWT
        // so the session() callback never needs to hit the DB on every page request (H-18)
        try {
          const dbUser = await prisma.user.findUnique({
            where: { id: parseInt(user.id) },
            select: {
              sessionVersion: true,
              role: true,
              canPost: true,
              handle: true,
              title: true,
              avatar: true,
              verified: true,
              isPremium: true,
              circleWelcomeSeen: true,
            },
          });
          if (dbUser) {
            token.sessionVersion = dbUser.sessionVersion ?? 1;
            token.role = dbUser.role;
            token.canPost = dbUser.canPost;
            token.handle = dbUser.handle;
            token.title = dbUser.title;
            token.avatar = blobStorageService.resolveMediaUrl(dbUser.avatar) ?? dbUser.avatar;
            token.verified = dbUser.verified;
            token.isPremium = dbUser.isPremium;
            token.circleWelcomeSeen = dbUser.circleWelcomeSeen ?? true;
          }
        } catch {}
        token.sub = user.id?.toString();
      }
      // Backfill missing profile fields for old JWT tokens (one-time migration)
      if (!trigger && token.sub && !token.handle) {
        try {
          const dbUser = await prisma.user.findUnique({
            where: { id: parseInt(token.sub) },
            select: {
              sessionVersion: true,
              role: true,
              canPost: true,
              handle: true,
              title: true,
              avatar: true,
              verified: true,
              isPremium: true,
              circleWelcomeSeen: true,
            },
          });
          if (dbUser) {
            token.sessionVersion = dbUser.sessionVersion ?? 1;
            token.role = dbUser.role;
            token.canPost = dbUser.canPost;
            token.handle = dbUser.handle;
            token.title = dbUser.title;
            token.avatar = blobStorageService.resolveMediaUrl(dbUser.avatar) ?? dbUser.avatar;
            token.verified = dbUser.verified;
            token.isPremium = dbUser.isPremium;
            token.circleWelcomeSeen = dbUser.circleWelcomeSeen ?? true;
          }
        } catch {}
      }
      // On explicit session update trigger, re-fetch to get fresh values
      if (trigger === "update" && token.sub) {
        try {
          const dbUser = await prisma.user.findUnique({
            where: { id: parseInt(token.sub) },
            select: {
              sessionVersion: true,
              role: true,
              canPost: true,
              handle: true,
              title: true,
              avatar: true,
              verified: true,
              isPremium: true,
              circleWelcomeSeen: true,
            },
          });
          if (dbUser) {
            token.sessionVersion = dbUser.sessionVersion ?? 1;
            token.role = dbUser.role;
            token.canPost = dbUser.canPost;
            token.handle = dbUser.handle;
            token.title = dbUser.title;
            token.avatar = blobStorageService.resolveMediaUrl(dbUser.avatar) ?? dbUser.avatar;
            token.verified = dbUser.verified;
            token.isPremium = dbUser.isPremium;
            token.circleWelcomeSeen = dbUser.circleWelcomeSeen ?? true;
          }
        } catch {}
      }
      return token;
    },
    async session({ session, token }: any) {
      if (session.user && token.sub) {
        // Hydrate session entirely from the JWT — no DB query needed here (H-18)
        (session.user as any).id = parseInt(token.sub);
        (session.user as any).role = token.role;
        (session.user as any).sessionVersion = token.sessionVersion ?? 1;
        (session.user as any).canPost = token.canPost;
        (session.user as any).handle = token.handle;
        (session.user as any).title = token.title;
        (session.user as any).avatar = token.avatar;
        (session.user as any).verified = token.verified;
        (session.user as any).isPremium = token.isPremium;
        (session.user as any).circleWelcomeSeen = token.circleWelcomeSeen ?? true;
      }
      return session;
    },
  },
});
