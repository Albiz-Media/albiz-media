/**
 * Whether the signed-in user follows `userId`, for a Follow/Following button.
 *
 * The followed-set the layout loads from the server (and updates on every
 * follow/unfollow) is the single source of truth. A list row's own `isFollowing`
 * is a copy taken when that list was fetched: it goes stale the moment the user
 * unfollows, and showing "Following" for it made the next tap send a second,
 * real follow. The row's copy is only used until the set has loaded.
 */
export function isFollowingUser(args: {
  following: ReadonlySet<number>;
  followingLoaded: boolean;
  userId: number;
  listHint?: boolean | null;
}): boolean {
  return args.followingLoaded ? args.following.has(args.userId) : Boolean(args.listHint);
}
