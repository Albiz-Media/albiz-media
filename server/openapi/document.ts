import { OpenAPIRegistry, OpenApiGeneratorV31 } from "@asteasolutions/zod-to-openapi";
import { ERROR_STATUS, type ErrorCode } from "@/server/http/errors";
import { AppConfigSchema } from "@/server/schemas/app-config";
import * as auth from "@/server/schemas/auth";
import { ClientInfoHeadersSchema, ErrorResponseSchema, dataResponse } from "@/server/schemas/common";
import type { z } from "@/server/schemas/zod";

const json = (description: string, schema: z.ZodType) => ({
  description,
  content: { "application/json": { schema } },
});

/** One entry per status, listing the codes the app may receive with it. */
function errors(codes: ErrorCode[]) {
  const byStatus = new Map<number, ErrorCode[]>();
  for (const code of codes) {
    const status = ERROR_STATUS[code];
    byStatus.set(status, [...(byStatus.get(status) ?? []), code]);
  }
  return Object.fromEntries(
    [...byStatus].map(([status, list]) => [status, json(list.join(", "), ErrorResponseSchema)]),
  );
}

type Endpoint = {
  method: "get" | "post";
  path: string;
  operationId: string;
  tag: string;
  summary: string;
  body?: z.ZodType;
  status?: 200 | 201;
  response: z.ZodType;
  signedIn?: boolean;
  codes: ErrorCode[];
};

const post = (
  path: string,
  operationId: string,
  summary: string,
  body: z.ZodType,
  response: z.ZodType,
  codes: ErrorCode[],
): Endpoint => ({
  method: "post",
  path: `/auth/${path}`,
  operationId,
  tag: "Auth",
  summary,
  body,
  response,
  codes: ["VALIDATION_FAILED", "UPGRADE_REQUIRED", "RATE_LIMITED", ...codes],
});

const ENDPOINTS: Endpoint[] = [
  {
    method: "get",
    path: "/config",
    operationId: "getAppConfig",
    tag: "App",
    summary: "Minimum and latest app builds per platform",
    response: AppConfigSchema,
    codes: [],
  },
  {
    ...post("register", "register", "Create an account and email a code", auth.RegisterRequestSchema,
      auth.RegisterResponseSchema, ["EMAIL_TAKEN", "ACCOUNT_BANNED"]),
    status: 201,
  },
  post("verify-email", "verifyEmail", "Confirm the emailed code and sign in", auth.VerifyEmailRequestSchema,
    auth.AuthSessionSchema, ["CODE_INVALID", "ACCOUNT_BANNED"]),
  post("resend-code", "resendCode", "Email a new sign-up code", auth.EmailRequestSchema,
    auth.SentResponseSchema, []),
  post("login", "login", "Sign in, or start the two-factor step", auth.LoginRequestSchema,
    auth.LoginResponseSchema, ["INVALID_CREDENTIALS", "EMAIL_NOT_VERIFIED", "ACCOUNT_BANNED"]),
  post("2fa/verify", "verifyTwoFactor", "Finish a two-factor sign-in", auth.TwoFactorRequestSchema,
    auth.AuthSessionSchema, ["CODE_INVALID", "SESSION_EXPIRED", "ACCOUNT_BANNED"]),
  post("2fa/resend", "resendTwoFactor", "Email a new two-factor code", auth.ChallengeRequestSchema,
    auth.SentResponseSchema, ["SESSION_EXPIRED", "ACCOUNT_BANNED"]),
  post("refresh", "refreshTokens", "Swap the refresh token for a new pair", auth.RefreshRequestSchema,
    auth.AuthSessionSchema, ["SESSION_EXPIRED", "ACCOUNT_BANNED"]),
  post("logout", "logout", "End this session", auth.RefreshRequestSchema, auth.DoneResponseSchema, []),
  post("forgot-password", "forgotPassword", "Email a password reset link", auth.EmailRequestSchema,
    auth.SentResponseSchema, []),
  {
    method: "get",
    path: "/me",
    operationId: "getMe",
    tag: "Account",
    summary: "The signed-in user's own profile",
    response: auth.ProfileSchema,
    signedIn: true,
    codes: ["UNAUTHORIZED", "SESSION_EXPIRED", "ACCOUNT_BANNED", "UPGRADE_REQUIRED"],
  },
];

/** The contract of the mobile API, built from the same schemas the routes use. */
export function buildOpenApiDocument() {
  const registry = new OpenAPIRegistry();
  const bearer = registry.registerComponent("securitySchemes", "bearerAuth", {
    type: "http",
    scheme: "bearer",
    bearerFormat: "JWT",
  });

  for (const endpoint of ENDPOINTS) {
    registry.registerPath({
      method: endpoint.method,
      path: `/api/mobile/v1${endpoint.path}`,
      operationId: endpoint.operationId,
      tags: [endpoint.tag],
      summary: endpoint.summary,
      ...(endpoint.signedIn ? { security: [{ [bearer.name]: [] }] } : {}),
      request: {
        headers: ClientInfoHeadersSchema,
        ...(endpoint.body
          ? { body: { required: true, content: { "application/json": { schema: endpoint.body } } } }
          : {}),
      },
      responses: {
        [endpoint.status ?? 200]: json("Success", dataResponse(endpoint.response)),
        ...errors([...endpoint.codes, "INTERNAL_ERROR"]),
      },
    });
  }

  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: "3.1.0",
    info: { title: "Albiz Mobile API", version: "1.0.0" },
  });
}
