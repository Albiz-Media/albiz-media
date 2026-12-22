import { describe, expect, it } from "vitest";
import { isFollowingUser } from "@/lib/follow-state";

describe("isFollowingUser", () => {
  it("trusts the loaded set over a stale list copy after an unfollow", () => {
    // The list was fetched while following user 7; the user then unfollowed, so the set is empty.
    expect(isFollowingUser({ following: new Set(), followingLoaded: true, userId: 7, listHint: true })).toBe(false);
  });

  it("shows Following when the loaded set has the user, even if the list copy says otherwise", () => {
    expect(isFollowingUser({ following: new Set([7]), followingLoaded: true, userId: 7, listHint: false })).toBe(true);
  });

  it("uses the list copy only until the set has loaded", () => {
    expect(isFollowingUser({ following: new Set(), followingLoaded: false, userId: 7, listHint: true })).toBe(true);
    expect(isFollowingUser({ following: new Set(), followingLoaded: false, userId: 7 })).toBe(false);
    expect(isFollowingUser({ following: new Set(), followingLoaded: false, userId: 7, listHint: null })).toBe(false);
  });
});
