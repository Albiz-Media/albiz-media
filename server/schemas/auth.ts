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
  })
  .openapi("Profile");

export const AuthSessionSchema = z
  .object({
    accessToken: z.string(),
    accessTokenExpiresAt: dateTime,
    refreshToken: z.string(),
    refreshTokenExpiresAt: dateTime,
    user: ProfileSchema,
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
