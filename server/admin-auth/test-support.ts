/**
 * For route tests that fake who is calling. The admin guard now reads the admin's own session
 * (`loadAdminSession`), so a test says "the caller is this user" by pointing that function at the
 * same fake it used for the website session. Only an ADMIN can have an admin session, so any other
 * role is refused (401), as in production.
 *
 *   vi.mock("@/server/admin-auth/session", async () => (await import("@/server/admin-auth/test-support")).fakeAdminSession(() => getAuthUserMock()));
 */
export function fakeAdminSession(whoIsCalling: () => unknown | Promise<unknown>) {
  return {
    loadAdminSession: async () => {
      const user = (await whoIsCalling()) as { role?: string } | null;
      return user && user.role === "ADMIN" ? { user, sessionId: "test-session" } : null;
    },
    loadAdminSessionFromCookie: async () => null,
    createAdminSession: async () => {
      throw new Error("not available in this test");
    },
    endAdminSession: async () => {},
  };
}
