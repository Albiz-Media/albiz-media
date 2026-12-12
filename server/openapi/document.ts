import { OpenAPIRegistry, OpenApiGeneratorV3 } from "@asteasolutions/zod-to-openapi";
import { ERROR_STATUS, type ErrorCode } from "@/server/http/errors";
import { AppConfigSchema } from "@/server/schemas/app-config";
import * as auth from "@/server/schemas/auth";
import * as device from "@/server/schemas/device";
import { ClientInfoHeadersSchema, ErrorResponseSchema, dataResponse } from "@/server/schemas/common";
import { z } from "@/server/schemas/zod";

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
  method: "get" | "post" | "put" | "patch" | "delete";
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

const SIGNED_IN: ErrorCode[] = ["UNAUTHORIZED", "SESSION_EXPIRED", "ACCOUNT_BANNED", "UPGRADE_REQUIRED"];

const signedIn = (
  method: Endpoint["method"],
  path: string,
  operationId: string,
  summary: string,
  response: z.ZodType,
  extra: { body?: z.ZodType; codes?: ErrorCode[]; tag?: string } = {},
): Endpoint => ({
  method,
  path,
  operationId,
  tag: extra.tag ?? "Account",
  summary,
  body: extra.body,
  response,
  signedIn: true,
  codes: [...SIGNED_IN, ...(extra.body ? (["VALIDATION_FAILED"] as ErrorCode[]) : []), ...(extra.codes ?? [])],
});

function account(): Endpoint[] {
  return [
    signedIn("get", "/me", "getMe", "The signed-in user's own profile", auth.ProfileSchema),
    signedIn("delete", "/me", "deleteAccount",
      "Hide the account now and erase it after 30 days. Signing in again cancels it.",
      auth.DeleteAccountResponseSchema,
      { body: auth.DeleteAccountRequestSchema, codes: ["INVALID_CREDENTIALS", "FORBIDDEN", "RATE_LIMITED"] }),
    signedIn("post", "/me/delete-code", "sendDeleteCode", "Email the code that confirms deleting (accounts without a password)",
      auth.SentResponseSchema, { codes: ["RATE_LIMITED"] }),
    signedIn("get", "/me/sessions", "listSessions", "Devices that are signed in", auth.ActiveSessionsSchema),
    signedIn("delete", "/me/sessions/{id}", "revokeSession", "Sign one other device out", auth.DoneResponseSchema,
      { codes: ["NOT_FOUND"] }),
    signedIn("post", "/me/sessions/revoke-all", "revokeOtherSessions", "Sign out every device but this one",
      auth.RevokeAllResponseSchema),
    signedIn("post", "/me/2fa/enable", "startTwoFactor", "Email a code to switch two-factor on",
      auth.SentResponseSchema, { codes: ["RATE_LIMITED"] }),
    signedIn("post", "/me/2fa/confirm", "confirmTwoFactor", "Switch two-factor on with the emailed code",
      auth.DoneResponseSchema, { body: auth.CodeRequestSchema, codes: ["CODE_INVALID", "RATE_LIMITED"] }),
    signedIn("post", "/me/2fa/disable", "disableTwoFactor", "Switch two-factor off",
      auth.DoneResponseSchema, { body: auth.DisableTwoFactorRequestSchema, codes: ["INVALID_CREDENTIALS", "RATE_LIMITED"] }),
  ];
}

function notifications(): Endpoint[] {
  const tag = "Notifications";
  return [
    signedIn("put", "/me/device", "registerDevice",
      "Save this phone's push token. Call it each time the app opens and when Firebase gives a new token.",
      auth.DoneResponseSchema, { tag, body: device.RegisterDeviceRequestSchema, codes: ["RATE_LIMITED"] }),
    signedIn("delete", "/me/device", "removeDevice",
      "Stop pushes to this phone. Call it when the person signs out.",
      auth.DoneResponseSchema, { tag, body: device.RemoveDeviceRequestSchema }),
    signedIn("get", "/me/notification-settings", "getNotificationSettings",
      "The push and email switches", device.NotificationSettingsSchema, { tag }),
    signedIn("patch", "/me/notification-settings", "updateNotificationSettings",
      "Change some of the push and email switches. Only the ones sent change.",
      device.NotificationSettingsSchema, { tag, body: device.UpdateNotificationSettingsRequestSchema }),
  ];
}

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
  ...account(),
  ...notifications(),
];

/** `{id}` in a path must be declared, or generated clients cannot call it. */
function pathParams(path: string) {
  const names = [...path.matchAll(/\{(\w+)\}/g)].map((match) => match[1]);
  if (names.length === 0) return {};
  return { params: z.object(Object.fromEntries(names.map((name) => [name, z.string().min(1)]))) };
}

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
        ...pathParams(endpoint.path),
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

  return new OpenApiGeneratorV3(registry.definitions).generateDocument({
    openapi: "3.0.3",
    info: { title: "Albiz Mobile API", version: "1.0.0" },
  });
}
