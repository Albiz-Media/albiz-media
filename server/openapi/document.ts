import { OpenAPIRegistry, OpenApiGeneratorV3 } from "@asteasolutions/zod-to-openapi";
import { ERROR_STATUS, type ErrorCode } from "@/server/http/errors";
import { AppConfigSchema } from "@/server/schemas/app-config";
import * as auth from "@/server/schemas/auth";
import * as comments from "@/server/schemas/comments";
import * as content from "@/server/schemas/content";
import * as people from "@/server/schemas/people";
import * as explore from "@/server/schemas/explore";
import * as device from "@/server/schemas/device";
import * as notices from "@/server/schemas/notifications";
import { RealtimeTicketSchema } from "@/server/schemas/realtime";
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
  /** A file upload: the body is multipart/form-data instead of JSON. */
  multipart?: boolean;
  query?: z.ZodObject;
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
  extra: { body?: z.ZodType; multipart?: boolean; query?: z.ZodObject; status?: 200 | 201; codes?: ErrorCode[]; tag?: string } = {},
): Endpoint => ({
  method,
  path,
  operationId,
  tag: extra.tag ?? "Account",
  summary,
  body: extra.body,
  multipart: extra.multipart,
  query: extra.query,
  status: extra.status,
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
    signedIn("post", "/me/delete-code", "sendDeleteCode",
      "Email the code that confirms deleting or deactivating (accounts without a password)",
      auth.SentResponseSchema, { codes: ["RATE_LIMITED"] }),
    signedIn("post", "/me/deactivate", "deactivateAccount",
      "Hide the account and sign out everywhere, until the person signs in again",
      auth.DoneResponseSchema, { body: auth.DeactivateAccountRequestSchema, codes: ["INVALID_CREDENTIALS", "RATE_LIMITED"] }),
    signedIn("post", "/me/password", "changePassword",
      "Change the password. This device stays signed in (refresh once); every other device is signed out.",
      auth.DoneResponseSchema, { body: auth.ChangePasswordRequestSchema, codes: ["INVALID_CREDENTIALS", "FORBIDDEN", "RATE_LIMITED"] }),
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
    signedIn("get", "/notifications", "listNotifications",
      "The Notifications list, newest first; several people who did the same to one post are one row",
      notices.NotificationsPageSchema, { tag, query: notices.NotificationsQuerySchema, codes: ["VALIDATION_FAILED"] }),
    signedIn("get", "/notifications/unread", "countUnreadNotifications",
      "The number on the bell and on the app icon", notices.UnreadCountSchema, { tag }),
    signedIn("post", "/notifications/read", "markNotificationsRead",
      "Mark some or all read (safe to repeat); answers with the number left",
      notices.UnreadCountSchema, { tag, body: notices.MarkNotificationsReadRequestSchema, codes: ["RATE_LIMITED"] }),
    signedIn("post", "/realtime/token", "getRealtimeTicket",
      "A pass for the live connection while the app is open (bell and profile numbers). Ask before every (re)connect.",
      RealtimeTicketSchema, { tag, codes: ["RATE_LIMITED"] }),
  ];
}

// Batch 1: feed, article reader, saving, likes, follows, getting started.
function reading(): Endpoint[] {
  return [
    signedIn("get", "/feed", "getFeed", "One page of the ranked feed for a chip, with this person's likes, saves and follows",
      content.FeedPageSchema, { tag: "Feed", query: content.FeedQuerySchema, codes: ["VALIDATION_FAILED", "RATE_LIMITED"] }),
    signedIn("get", "/articles/{key}", "getArticle", "One story or Circle post by number or link name, with its body as blocks",
      content.ArticleSchema, { tag: "Feed", codes: ["NOT_FOUND"] }),
    signedIn("put", "/posts/{id}/like", "likePost", "Like a story or post (safe to repeat)", content.LikeStateSchema,
      { tag: "Social", codes: ["NOT_FOUND", "RATE_LIMITED", "VALIDATION_FAILED"] }),
    signedIn("delete", "/posts/{id}/like", "unlikePost", "Take a like back (safe to repeat)", content.LikeStateSchema,
      { tag: "Social", codes: ["NOT_FOUND", "RATE_LIMITED", "VALIDATION_FAILED"] }),
    signedIn("put", "/users/{id}/follow", "followUser", "Follow someone (safe to repeat)", content.FollowStateSchema,
      { tag: "Social", codes: ["NOT_FOUND", "RATE_LIMITED", "VALIDATION_FAILED"] }),
    signedIn("delete", "/users/{id}/follow", "unfollowUser", "Stop following someone (safe to repeat)", content.FollowStateSchema,
      { tag: "Social", codes: ["NOT_FOUND", "RATE_LIMITED", "VALIDATION_FAILED"] }),
    signedIn("get", "/saved/folders", "listSaveFolders", "Quick Save, then the person's folders", content.SaveFoldersSchema,
      { tag: "Saved" }),
    signedIn("post", "/saved/folders", "createSaveFolder", "Make a new folder", content.SaveFolderSchema,
      { tag: "Saved", body: content.CreateFolderRequestSchema, status: 201, codes: ["RATE_LIMITED"] }),
    signedIn("put", "/saved/{postId}", "savePost", "Save to Quick Save (folderId null) or a folder; saving again moves it",
      content.SavedStateSchema, { tag: "Saved", body: content.SaveRequestSchema, codes: ["NOT_FOUND"] }),
    signedIn("delete", "/saved/{postId}", "unsavePost", "Remove from saved (safe to repeat)", content.SavedStateSchema,
      { tag: "Saved" }),
    signedIn("get", "/topics", "listTopics", "Topics to pick in getting started", content.TopicsSchema, { tag: "Setup" }),
    signedIn("get", "/me/interests", "getInterests", "The topics the person picked", content.InterestsSchema, { tag: "Setup" }),
    signedIn("put", "/me/interests", "setInterests", "Replace the person's topics (unknown ids are ignored)",
      content.InterestsSchema, { tag: "Setup", body: content.UpdateInterestsRequestSchema, codes: ["RATE_LIMITED"] }),
    signedIn("get", "/people/suggested", "suggestedPeople", "People worth following, not yet followed",
      content.SuggestedPeopleSchema, { tag: "Setup" }),
    signedIn("patch", "/me", "updateMe", "Birth year (13 or older) and gender; only the fields sent change",
      auth.ProfileSchema, { tag: "Setup", body: people.UpdateMeRequestSchema, codes: ["RATE_LIMITED"] }),
  ];
}

// Batch 2: profiles, editing yours, the saved library, mute, block, report.
function profiles(): Endpoint[] {
  const tag = "People";
  return [
    signedIn("get", "/me/overview", "getMyOverview", "Everything the You tab shows", people.MyOverviewSchema, { tag }),
    signedIn("get", "/users/{id}", "getPerson", "A person's profile, by number or username", people.PersonProfileSchema,
      { tag, codes: ["NOT_FOUND"] }),
    signedIn("get", "/users/{id}/content", "getPersonContent", "A person's stories (kind=article) or Circle posts (kind=post)",
      content.FeedPageSchema, { tag, query: people.PersonContentQuerySchema, codes: ["NOT_FOUND", "VALIDATION_FAILED"] }),
    signedIn("get", "/users/{id}/followers", "listFollowers", "People who follow this person, newest first", explore.PersonHitPageSchema,
      { tag, query: people.FollowListQuerySchema, codes: ["NOT_FOUND", "VALIDATION_FAILED"] }),
    signedIn("get", "/users/{id}/following", "listFollowing", "People this person follows, newest first", explore.PersonHitPageSchema,
      { tag, query: people.FollowListQuerySchema, codes: ["NOT_FOUND", "VALIDATION_FAILED"] }),
    signedIn("get", "/handles/{handle}", "checkHandle", "Whether a username can be yours", people.HandleAvailabilitySchema,
      { tag, codes: ["RATE_LIMITED"] }),
    signedIn("put", "/me/photo", "setProfilePhoto", "Upload a new profile photo (JPEG, PNG or WebP, under 8 MB)",
      people.PhotoResultSchema, { tag, body: people.PhotoUploadSchema, multipart: true, codes: ["RATE_LIMITED"] }),
    signedIn("delete", "/me/photo", "removeProfilePhoto", "Remove the profile photo", people.PhotoResultSchema, { tag }),
    signedIn("put", "/me/cover", "setCoverPhoto", "Upload a new cover (JPEG, PNG or WebP, under 8 MB)",
      people.PhotoResultSchema, { tag, body: people.PhotoUploadSchema, multipart: true, codes: ["RATE_LIMITED"] }),
    signedIn("delete", "/me/cover", "removeCoverPhoto", "Remove the cover", people.PhotoResultSchema, { tag }),
    signedIn("put", "/users/{id}/mute", "muteUser", "Mute someone (their posts leave your feed)", people.MuteStateSchema,
      { tag: "Safety", codes: ["NOT_FOUND", "VALIDATION_FAILED", "RATE_LIMITED"] }),
    signedIn("delete", "/users/{id}/mute", "unmuteUser", "Unmute someone", people.MuteStateSchema,
      { tag: "Safety", codes: ["NOT_FOUND", "VALIDATION_FAILED", "RATE_LIMITED"] }),
    signedIn("put", "/users/{id}/block", "blockUser", "Block someone (also ends follows both ways)", people.BlockStateSchema,
      { tag: "Safety", codes: ["NOT_FOUND", "VALIDATION_FAILED", "RATE_LIMITED"] }),
    signedIn("delete", "/users/{id}/block", "unblockUser", "Unblock someone", people.BlockStateSchema,
      { tag: "Safety", codes: ["NOT_FOUND", "VALIDATION_FAILED", "RATE_LIMITED"] }),
    signedIn("post", "/users/{id}/report", "reportPerson", "Report an account (fake, impersonating, spam, ...) to the Albiz team", auth.DoneResponseSchema,
      { tag: "Safety", body: people.PersonReportRequestSchema, codes: ["NOT_FOUND", "VALIDATION_FAILED", "RATE_LIMITED"] }),
    signedIn("get", "/me/muted", "listMutedPeople", "People you muted, newest first", people.PeoplePageSchema,
      { tag: "Safety", query: people.PeopleListQuerySchema, codes: ["VALIDATION_FAILED"] }),
    signedIn("get", "/me/blocked", "listBlockedPeople", "People you blocked, newest first", people.PeoplePageSchema,
      { tag: "Safety", query: people.PeopleListQuerySchema, codes: ["VALIDATION_FAILED"] }),
    signedIn("post", "/posts/{id}/report", "reportPost", "Report a story or post to the editors", auth.DoneResponseSchema,
      { tag: "Safety", body: people.ReportRequestSchema, codes: ["NOT_FOUND", "VALIDATION_FAILED", "RATE_LIMITED"] }),
    signedIn("post", "/posts/{id}/not-interested", "markNotInterested", "Not interested: fewer stories like this one", auth.DoneResponseSchema,
      { tag: "Safety", codes: ["NOT_FOUND"] }),
    signedIn("get", "/saved/items", "listSavedItems", "Saved stories and posts, by folder and kind", content.FeedPageSchema,
      { tag: "Saved", query: people.SavedItemsQuerySchema, codes: ["NOT_FOUND", "VALIDATION_FAILED"] }),
  ];
}

// Explore and search.
function exploreEndpoints(): Endpoint[] {
  const tag = "Explore";
  return [
    signedIn("get", "/explore", "getExplore", "The Explore tab: trending topics, trending now, people to follow", explore.ExploreHomeSchema,
      { tag, codes: ["RATE_LIMITED"] }),
    signedIn("get", "/search/suggest", "searchSuggestions", "Tags, people and story titles while typing (2+ letters)",
      explore.SearchSuggestionsSchema, { tag, query: explore.SearchSuggestQuerySchema, codes: ["VALIDATION_FAILED", "RATE_LIMITED"] }),
    signedIn("get", "/search/stories", "searchStories", "Stories and Circle posts that match, newest first",
      content.FeedPageSchema, { tag, query: explore.SearchStoriesQuerySchema, codes: ["VALIDATION_FAILED", "RATE_LIMITED"] }),
    signedIn("get", "/search/people", "searchPeople", "People by name or username; Individuals or Companies, role and followed filters",
      explore.PersonHitPageSchema, { tag, query: explore.SearchPeopleQuerySchema, codes: ["VALIDATION_FAILED", "RATE_LIMITED"] }),
    signedIn("get", "/search/tags", "searchTags", "#tags that start with the words, most used first",
      explore.TagHitsSchema, { tag, query: explore.SearchTagsQuerySchema, codes: ["VALIDATION_FAILED", "RATE_LIMITED"] }),
    signedIn("get", "/tags/{tag}", "getTagPage", "One #tag: counts, and its stories and posts, Top or Latest",
      explore.TagPageSchema, { tag, query: explore.TagPageQuerySchema, codes: ["NOT_FOUND", "VALIDATION_FAILED", "RATE_LIMITED"] }),
  ];
}

// Comments on stories and Circle posts (batch 3).
function commentsEndpoints(): Endpoint[] {
  const tag = "Comments";
  return [
    signedIn("get", "/posts/{id}/comments", "listComments",
      "Comments on a story or post, newest first; with parentId, the replies to one comment, oldest first. Comments of people blocked either way are left out.",
      comments.CommentsPageSchema, { tag, query: comments.CommentsQuerySchema, codes: ["NOT_FOUND", "VALIDATION_FAILED"] }),
    signedIn("post", "/posts/{id}/comments", "addComment",
      "Write a comment, or a reply with parentId (up to 2,000 characters; same limits as the website)",
      comments.AddedCommentSchema, { tag, body: comments.AddCommentRequestSchema, status: 201, codes: ["NOT_FOUND", "FORBIDDEN", "RATE_LIMITED"] }),
    signedIn("delete", "/comments/{id}", "deleteComment",
      "Delete your own comment (its replies go with it)",
      comments.RemovedCommentSchema, { tag, codes: ["NOT_FOUND"] }),
    signedIn("put", "/comments/{id}/like", "likeComment", "Heart a comment or reply (safe to repeat)",
      comments.CommentLikeStateSchema, { tag, codes: ["NOT_FOUND", "RATE_LIMITED"] }),
    signedIn("delete", "/comments/{id}/like", "unlikeComment", "Take a heart back (safe to repeat)",
      comments.CommentLikeStateSchema, { tag, codes: ["NOT_FOUND", "RATE_LIMITED"] }),
    signedIn("post", "/comments/{id}/report", "reportComment",
      "Report a comment to the editors, with the website's reasons",
      auth.DoneResponseSchema, { tag: "Safety", body: people.ReportRequestSchema, codes: ["NOT_FOUND", "VALIDATION_FAILED", "RATE_LIMITED"] }),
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
  ...reading(),
  ...profiles(),
  ...commentsEndpoints(),
  ...exploreEndpoints(),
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
        ...(endpoint.query ? { query: endpoint.query } : {}),
        ...(endpoint.body
          ? { body: { required: true, content: { [endpoint.multipart ? "multipart/form-data" : "application/json"]: { schema: endpoint.body } } } }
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
