import type { CandidatePost } from "./candidates";
import type { UserContext } from "./scorer";

// Shared fixtures for characterization tests (Task 0.1). Test-only.
let seq = 1;
export function makePost(over: Partial<CandidatePost> = {}): CandidatePost {
  const id = over.id ?? seq++;
  return {
    id,
    userId: 100 + id,
    type: "post",
    content: "hello world",
    title: null,
    description: null,
    date: "",
    time: null,
    image: null,
    tags: [],
    views: "0",
    likes: "0",
    comments: "0",
    shares: "0",
    likesCount: 0,
    commentsCount: 0,
    sharesCount: 0,
    viewsCount: 0,
    createdAt: new Date(),
    source: "out-of-network",
    countryCode: null,
    contentScope: "GLOBAL",
    ...over,
  };
}

export function makeCtx(over: Partial<UserContext> = {}): UserContext {
  return {
    followingIds: new Set(),
    userTags: [],
    engagementHistory: new Map(),
    authorHistory: new Map(),
    totalEngagements: 0,
    ...over,
  };
}

export const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);
