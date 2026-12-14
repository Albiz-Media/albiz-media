import { prisma } from "@/lib/prisma";
import { callWebRoute, loadWebUser, throwIfWebFailed } from "@/server/http/web-bridge";
import type { SuggestedPerson } from "@/server/schemas/content";

/**
 * Getting started (after sign-up): topics, interests, people to follow, birth year and gender.
 * Changes go through the website's routes, so the website's onboarding and the app's write the
 * same data the same way; plain reads (topics, my interests) read the tables directly.
 */

/**
 * The 12 getting-started topics, the same ones the website's "Set up your feed" shows, with its
 * short labels. Their ids are the ranking taxonomy's (app/lib/algorithm/taxonomy.ts keeps them
 * "so saved interests still match"), so a picked topic feeds the ranking directly. The
 * `ContentTopic` table is not used: it is empty in development and holds a different list.
 */
export const SETUP_TOPICS: { id: string; label: string }[] = [
  { id: "business", label: "Business" },
  { id: "tech", label: "Technology" },
  { id: "ai", label: "AI" },
  { id: "marketing", label: "Marketing" },
  { id: "design", label: "Design" },
  { id: "science", label: "Science" },
  { id: "health", label: "Health" },
  { id: "entertainment", label: "Entertainment" },
  { id: "sports", label: "Sports" },
  { id: "news", label: "News" },
  { id: "policy", label: "Policy" },
  { id: "economy", label: "Economy" },
];

export async function listTopics(): Promise<{ id: string; label: string }[]> {
  return SETUP_TOPICS;
}

export async function getInterests(userId: number): Promise<{ topics: string[] }> {
  const rows = await prisma.userInterest.findMany({ where: { userId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { name: true } });
  return { topics: rows.map((row) => row.name) };
}

export async function setInterests(userId: number, topics: string[]): Promise<{ topics: string[] }> {
  const known = new Set((await listTopics()).map((topic) => topic.id));
  const chosen = [...new Set(topics.filter((topic) => known.has(topic)))];
  const user = await loadWebUser(userId);
  const answer = await callWebRoute(user, (await import("@/app/api/interests/route")).POST, { method: "POST", path: "/api/interests", body: { userId, interests: chosen } });
  throwIfWebFailed(answer);
  return getInterests(userId);
}

function countOf(value: unknown): number {
  const text = String(value ?? "0").replace(/,/g, "").trim().toLowerCase();
  if (text.endsWith("m")) return Math.round(parseFloat(text) * 1_000_000);
  if (text.endsWith("k")) return Math.round(parseFloat(text) * 1_000);
  return parseInt(text, 10) || 0;
}

/** People worth following (the website's ranking), without the ones already followed. */
export async function suggestedPeople(userId: number, limit = 10): Promise<SuggestedPerson[]> {
  const user = await loadWebUser(userId);
  const answer = await callWebRoute(user, (await import("@/app/api/users/suggested/route")).GET, { path: "/api/users/suggested", query: { limit } });
  throwIfWebFailed(answer);
  const people: any[] = Array.isArray(answer.json) ? answer.json : [];
  const ids = people.map((person) => Number(person.id)).filter((id) => id !== userId);
  const counts = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, followersCount: true } });
  const followers = new Map(counts.map((row) => [row.id, row.followersCount]));
  return people
    .filter((person) => Number(person.id) !== userId)
    .map((person) => ({
      id: Number(person.id),
      name: String(person.name),
      handle: String(person.handle),
      avatarUrl: person.avatar || null,
      title: person.title?.trim() || null,
      verified: !!person.verified,
      isPremium: !!person.isPremium,
      followers: followers.get(Number(person.id)) ?? countOf(person.followers),
      following: false,
    }));
}

/** Birth year and gender. 'unspecified' ("Prefer not to say") clears the gender. */
export async function updateBasics(userId: number, update: { birthYear?: number; gender?: "male" | "female" | "unspecified" }): Promise<void> {
  const body: Record<string, unknown> = {};
  if (update.birthYear !== undefined) body.birthYear = update.birthYear;
  if (update.gender !== undefined) body.gender = update.gender === "unspecified" ? "" : update.gender;
  const user = await loadWebUser(userId);
  const answer = await callWebRoute(user, (await import("@/app/api/user/profile/route")).PATCH, { method: "PATCH", path: "/api/user/profile", body });
  throwIfWebFailed(answer);
}
