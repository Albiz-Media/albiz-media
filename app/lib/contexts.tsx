"use client";

import { createContext } from "react";

export const FollowingContext = createContext<{
  following: Set<number>;
  /** True once `following` holds the server's list. Until then a list row's own isFollowing is the best guess. */
  followingLoaded: boolean;
  toggleFollow: (userId: number) => void;
}>({ following: new Set(), followingLoaded: false, toggleFollow: () => { } });

export const ArticleContext = createContext<{
  selectedArticle: number | null;
  setSelectedArticle: (id: number | null) => void;
}>({ selectedArticle: null, setSelectedArticle: () => { } });

export const CreatePostContext = createContext<{
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
}>({ isOpen: false, setIsOpen: () => { } });

export const CreateStoryContext = createContext<{
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
}>({ isOpen: false, setIsOpen: () => { } });

// Must stay in step with `enum UserRole` in prisma/schema.prisma. UPLOADER was
// missing here while the database and the session both issued it, so
// `userRole === "UPLOADER"` was a type error and no UI could branch on the
// role — which is why the member sidebar had no uploader case and served
// signed-out chrome to signed-in uploaders instead.
//
// Declared as a runtime array so the drift is testable: app/lib/contexts.test.ts
// compares it against Prisma's generated UserRole enum and fails if a role is
// added to the schema without reaching the UI.
export const USER_ROLES = ["NORMAL", "CIRCLE", "ADMIN", "AUTHOR", "EDITOR", "UPLOADER"] as const;

export type UserRoleType = (typeof USER_ROLES)[number] | null;

export type InteractionContext = 'like' | 'comment' | 'save' | 'follow' | 'default';

export type UserProfile = {
  name: string;
  avatar: string;
  title: string;
  handle: string;
  verified: boolean;
  isPremium: boolean;
  email: string;
  circleWelcomeSeen?: boolean;
} | null;

export const AuthContext = createContext<{
  isSignedIn: boolean;
  userRole: UserRoleType;
  currentUserId: number;
  canPost: boolean;
  userProfile: UserProfile;
  unreadNotifCount: number;
  unreadMessagesCount: number;
  signOut: (options?: { callbackUrl?: string, skipNextAuth?: boolean }) => Promise<void> | void;
  signIn: (role?: UserRoleType, userId?: number, canPost?: boolean, profile?: UserProfile) => void;
  openAuthModal: (mode: "signin" | "signup", context?: InteractionContext) => void;
  requireGuestAuth: (context: InteractionContext, callback: () => void) => void;
  updateUserProfile: (profile: UserProfile) => void;
}>({ isSignedIn: false, userRole: null, currentUserId: 0, canPost: false, userProfile: null, unreadNotifCount: 0, unreadMessagesCount: 0, signOut: () => { }, signIn: () => { }, openAuthModal: () => { }, requireGuestAuth: (_ctx, _cb) => { }, updateUserProfile: () => { } });

export const StoryContext = createContext<{
  hasActiveStory: boolean;
  setHasActiveStory: (v: boolean) => void;
  showStoryViewer: boolean;
  setShowStoryViewer: (v: boolean) => void;
  storyViewingUserId: number | null;
  setStoryViewingUserId: (id: number | null) => void;
  showStoryCreator: boolean;
  setShowStoryCreator: (v: boolean) => void;
  showCreatePost: boolean;
  setShowCreatePost: (v: boolean) => void;
  showCreateArticle: boolean;
  setShowCreateArticle: (v: boolean) => void;
  editArticleId: number | null;
  setEditArticleId: (id: number | null) => void;
  showCreateContent: boolean;
  setShowCreateContent: (v: boolean) => void;
  adStory: any | null;
  setAdStory: (v: any | null) => void;
  articleRefreshKey: number;
  triggerArticleRefresh: () => void;
}>({ hasActiveStory: true, setHasActiveStory: () => { }, showStoryViewer: false, setShowStoryViewer: () => { }, storyViewingUserId: null, setStoryViewingUserId: () => { }, showStoryCreator: false, setShowStoryCreator: () => { }, showCreatePost: false, setShowCreatePost: () => { }, showCreateArticle: false, setShowCreateArticle: () => { }, editArticleId: null, setEditArticleId: () => { }, showCreateContent: false, setShowCreateContent: () => { }, adStory: null, setAdStory: () => { }, articleRefreshKey: 0, triggerArticleRefresh: () => { } });

// UX-20: the custom-domain decision used to be made in a client effect, which
// meant the whole member shell was gated behind a loader until it resolved —
// and because the gate also ran during SSR, the server emitted that loader
// instead of any content. The host is something the server already knows from
// the request, so it is resolved there and handed down here. Computing it in a
// client useState initialiser instead would diverge from the server HTML and
// trip a hydration mismatch.
export const HostContext = createContext<{
  isCustomDomain: boolean;
}>({ isCustomDomain: false });

export const MobileContext = createContext<{
  isMobile: boolean;
}>({ isMobile: false });

export function getAuthSubtitle(mode: "signin" | "signup", context?: InteractionContext): string {
  switch (context) {
    case "like":
    case "comment":
      return mode === "signin"
        ? "Don't miss out! Sign in to engage."
        : "Don't miss out! Sign up to engage.";
    case "save":
      return mode === "signin"
        ? "Don't lose this post! Sign in."
        : "Don't lose this post! Sign up.";
    case "follow":
      return mode === "signin"
        ? "Never miss their updates! Sign in."
        : "Never miss their updates! Sign up.";
    default:
      return mode === "signin"
        ? "Sign in to your Albiz account"
        : "Join the Albiz community";
  }
}
