import { prisma } from "@/lib/prisma";
import { comparePassword, generateToken, hashPassword } from "@/app/lib/auth-crypto";
import { sendEmail } from "@/app/lib/email";
import { resetPasswordTemplate } from "@/app/lib/email-templates";
import { logActivity } from "@/lib/activity-logger";
import { notifyAdmin } from "@/lib/admin-notifier";
import { validateNewPassword } from "@/lib/password-breach";
import { hashResetToken } from "@/lib/reset-token";

// Account rules shared by the web and mobile routes. Each route words its own
// answers and applies its own request limits.

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** While deactivated, `email` holds a placeholder and the address is kept aside. */
export const realEmail = (user: { email: string; originalEmail: string | null }) =>
  user.originalEmail || user.email;

type AccountByEmail = { id: number; name: string; email: string; emailVerified: Date | null };

/**
 * Finds an account however the address was capitalised. Send any mail to the
 * returned `email`, never to the text that was typed.
 */
export async function findUserByEmail(email: string): Promise<AccountByEmail | null> {
  const normalized = normalizeEmail(email);
  const exact = await prisma.user.findUnique({
    where: { email: normalized },
    select: { id: true, name: true, email: true, emailVerified: true },
  });
  if (exact) return exact;

  // Accounts stored with capitals. Not ILIKE: `_` in an address is not a wildcard.
  const rows = await prisma.$queryRaw<AccountByEmail[]>`
    SELECT id, name, email, "emailVerified" FROM "User" WHERE lower(email) = ${normalized} LIMIT 1
  `;
  return rows[0] ?? null;
}

// Compared against when there is no account, so both answers take as long.
const NO_ACCOUNT_HASH = `${"0".repeat(128)}.${"0".repeat(32)}`;

/** The password step of signing in. Deactivated accounts are found too. */
export async function checkPassword(email: string, password: string) {
  const normalized = normalizeEmail(email);
  const user =
    (await prisma.user.findUnique({ where: { email: normalized } })) ??
    (await prisma.user.findFirst({ where: { originalEmail: normalized } }));

  if (!user) {
    await comparePassword(password, NO_ACCOUNT_HASH);
    return { status: "not_found" as const };
  }
  if (!(await comparePassword(password, user.password))) return { status: "wrong_password" as const };
  if (user.banned) return { status: "banned" as const };
  return { status: "ok" as const, user };
}

/**
 * Signing in ends a deactivation, and cancels a deletion that is still waiting. Call it only after every step has passed,
 * two-factor included: a password alone must not bring an account back.
 */
export async function reactivate<
  U extends {
    id: number;
    name: string;
    handle: string;
    avatar: string;
    email: string;
    originalEmail: string | null;
    deactivatedAt: Date | null;
    deletionScheduledAt: Date | null;
  },
>(user: U): Promise<U & { deletionCancelled: boolean }> {
  if (!user.deactivatedAt) return { ...user, deletionCancelled: false };
  const restored = {
    email: realEmail(user),
    originalEmail: null,
    deactivatedAt: null,
    reactivationDate: null,
    deletionScheduledAt: null,
  };
  // `deletedAt` guards against the purge job having run meanwhile.
  await prisma.user.updateMany({ where: { id: user.id, deletedAt: null }, data: restored });
  logActivity({
    eventType: "REACTIVATE",
    userId: user.id,
    userName: user.name,
    handle: user.handle,
    avatar: user.avatar || undefined,
  });
  return { ...user, ...restored, deletionCancelled: user.deletionScheduledAt !== null };
}

type NewAccount = {
  name: string;
  email: string;
  password: string;
  /** The web's emailed link. The app verifies with a code instead. */
  verification?: { tokenHash: string; expiresAt: Date };
};

type CreateResult =
  | { status: "created"; user: { id: number; name: string; email: string; handle: string } }
  | { status: "banned" }
  | { status: "taken" }
  | { status: "weak_password"; message: string };

export async function createAccount(input: NewAccount): Promise<CreateResult> {
  const email = normalizeEmail(input.email);
  const name = input.name.trim();

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return { status: existing.banned ? "banned" : "taken" };

  let handle = email.split("@")[0].replace(/[^a-z0-9_]/g, "").slice(0, 20) || "user";
  const taken = await prisma.user.findUnique({ where: { handle } });
  if (taken) handle = `${handle}${Date.now() % 10000}`;

  const problem = await validateNewPassword(input.password);
  if (problem) return { status: "weak_password", message: problem };

  let id: number;
  try {
    ({ id } = await prisma.user.create({
      data: {
        name,
        email,
        handle,
        password: await hashPassword(input.password),
        title: "",
        avatar: "",
        verificationToken: input.verification?.tokenHash ?? null,
        verificationTokenExpiry: input.verification?.expiresAt ?? null,
      },
      select: { id: true },
    }));
  } catch (error) {
    // Two sign-ups at the same moment.
    if ((error as { code?: string }).code === "P2002") return { status: "taken" };
    throw error;
  }

  logActivity({ eventType: "SIGNUP", userId: id, userName: name, handle });
  notifyAdmin({
    type: "NEW_USER",
    title: "New user registered",
    message: `${name} (@${handle}) joined Albiz Media`,
    metadata: { userId: id, email, handle },
  });

  return { status: "created", user: { id, name, email, handle } };
}

/** Emails the reset link if the account exists. Says nothing either way. */
export async function requestPasswordReset(email: string): Promise<void> {
  const user = await findUserByEmail(email);
  if (!user) return;

  const token = generateToken();
  await prisma.user.update({
    where: { id: user.id },
    data: {
      resetPasswordToken: hashResetToken(token), // only the email holds the code
      resetPasswordTokenExpiry: new Date(Date.now() + 60 * 60_000),
    },
  });
  const { subject, html } = resetPasswordTemplate({ name: user.name, token });
  await sendEmail({ to: user.email, subject, html, templateKey: "reset-password" });
}
