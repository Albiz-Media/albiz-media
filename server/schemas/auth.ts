import { z } from "./zod";

const email = z.string().trim().max(254).email().openapi({ example: "nina@example.com" });
const password = z.string().min(1).max(200);
const code = z.string().regex(/^\d{6}$/, "Enter the 6-digit code").openapi({ example: "123456" });
const installationId = z
  .string()
  .regex(/^[A-Za-z0-9._-]{8,64}$/, "Not a valid installation id")
  .openapi({ description: "A random id the app creates once per install and keeps." });
const challengeToken = z.string().min(20).max(2000);
const refreshToken = z.string().min(20).max(200);
const dateTime = z.string().openapi({ format: "date-time" });

// ─── Requests ────────────────────────────────────────────────────────────────

export const RegisterRequestSchema = z
  .object({ name: z.string().trim().min(1, "Enter your name").max(100), email, password })
  .openapi("RegisterRequest");

export const EmailRequestSchema = z.object({ email }).openapi("EmailRequest");

export const VerifyEmailRequestSchema = z.object({ email, code, installationId }).openapi("VerifyEmailRequest");

export const LoginRequestSchema = z.object({ email, password, installationId }).openapi("LoginRequest");

export const TwoFactorRequestSchema = z
  .object({ challengeToken, code, installationId })
  .openapi("TwoFactorRequest");

export const ChallengeRequestSchema = z.object({ challengeToken }).openapi("ChallengeRequest");

export const RefreshRequestSchema = z.object({ refreshToken }).openapi("RefreshRequest");

// ─── Responses ───────────────────────────────────────────────────────────────

export const ProfileSchema = z
  .object({
    id: z.number().int(),
    name: z.string(),
    handle: z.string(),
    email: z.string(),
    avatarUrl: z.string().nullable(),
    title: z.string(),
    bio: z.string().nullable(),
    role: z.string(),
    verified: z.boolean(),
    isPremium: z.boolean(),
    canPost: z.boolean(),
    twoFactorEnabled: z.boolean(),
    createdAt: dateTime,
    // Added after the first app build: optional, so app and server can ship in either order.
    birthYear: z.number().int().nullable().optional().openapi({ description: "Null until the person answers it in getting started." }),
    gender: z.enum(["male", "female"]).nullable().optional().openapi({ description: "Null when not given or 'prefer not to say'." }),
  })
  .openapi("Profile");

export const AuthSessionSchema = z
  .object({
    accessToken: z.string(),
    accessTokenExpiresAt: dateTime,
    refreshToken: z.string(),
    refreshTokenExpiresAt: dateTime,
    user: ProfileSchema,
    deletionCancelled: z.boolean().openapi({ description: "True when this sign-in cancelled a waiting deletion." }),
  })
  .openapi("AuthSession");

/** One flat shape, which generated clients handle better than a union. */
export const LoginResponseSchema = z
  .object({
    twoFactorRequired: z.boolean(),
    challengeToken: z.string().nullable().openapi({ description: "Set when a code is required." }),
    email: z.string().nullable().openapi({ description: "Where the code was sent." }),
    session: AuthSessionSchema.nullable().openapi({ description: "Set when signed in." }),
  })
  .openapi("LoginResponse");

export const RegisterResponseSchema = z.object({ email: z.string() }).openapi("RegisterResponse");
export const SentResponseSchema = z.object({ sent: z.boolean() }).openapi("SentResponse");
export const DoneResponseSchema = z.object({ done: z.boolean() }).openapi("DoneResponse");

export type Profile = z.infer<typeof ProfileSchema>;
export type AuthSession = z.infer<typeof AuthSessionSchema>;
export type LoginResponse = z.infer<typeof LoginResponseSchema>;

// ─── Account (signed in) ─────────────────────────────────────────────────────

const proof = {
  password: z.string().max(200).optional().openapi({ description: "For accounts that have a password." }),
  code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code").optional()
    .openapi({ description: "Emailed code, for accounts that sign in with Google or Apple.", example: "123456" }),
};

export const CodeRequestSchema = z.object({ code }).openapi("CodeRequest");

export const DisableTwoFactorRequestSchema = z.object(proof).openapi("DisableTwoFactorRequest");

export const DeleteAccountRequestSchema = z
  .object({ ...proof, reason: z.string().trim().max(200).optional() })
  .openapi("DeleteAccountRequest");

export const DeactivateAccountRequestSchema = z.object(proof).openapi("DeactivateAccountRequest");

export const ChangePasswordRequestSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password.").max(200, "Use 200 characters or fewer."),
    newPassword: z.string().min(1, "Enter a new password.").max(200, "Use 200 characters or fewer.")
      .openapi({ description: "At least 8 characters, not a common or breached password." }),
  })
  .openapi("ChangePasswordRequest", {
    description: "Errors name the field in `error.fields`: currentPassword (wrong password) or newPassword (not allowed).",
  });

export const ActiveSessionSchema = z
  .object({
    id: z.string(),
    current: z.boolean().openapi({ description: "True for the device making this request." }),
    platform: z.enum(["web", "ios", "android"]),
    browser: z.string().nullable(),
    os: z.string().nullable(),
    deviceModel: z.string().nullable(),
    appVersion: z.string().nullable(),
    lastActiveAt: dateTime,
    createdAt: dateTime,
  })
  .openapi("ActiveSession");

export const ActiveSessionsSchema = z.array(ActiveSessionSchema).openapi("ActiveSessions");

export const DeleteAccountResponseSchema = z
  .object({ deletionAt: dateTime.openapi({ description: "When the account will be erased. Signing in before then cancels it." }) })
  .openapi("DeleteAccountResponse");

export const RevokeAllResponseSchema = z.object({ done: z.boolean() }).openapi("RevokeAllResponse");
