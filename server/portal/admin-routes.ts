/**
 * Routes that cannot require an admin session because they are how one is made. Each is public
 * by nature, says so in a comment at its top, and is covered by server/admin-auth/admin-auth.db.test.ts.
 */
export const PUBLIC_BY_NATURE: Record<string, string> = {
  "app/api/admin/auth/sign-in/route.ts": "password step; limited per email and address",
  "app/api/admin/auth/code/route.ts": "emailed-code step; needs the signed challenge from sign-in",
  "app/api/admin/auth/resend/route.ts": "sends the code again; needs the signed challenge",
  "app/api/admin/auth/sign-out/route.ts": "ends the cookie's session if there is one",
  "app/api/admin/auth/session/route.ts": "reports signed-out / signed-in so the page can pick a screen",
  "app/api/admin/auth/forgot-password/route.ts": "emails an admin-only reset link; answers the same for every address; limited per address",
  "app/api/admin/auth/reset-password/route.ts": "needs the one-time link from the email; limited per address",
};
