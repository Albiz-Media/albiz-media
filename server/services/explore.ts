import { Prisma } from "@prisma/client";
import { blobStorageService } from "@/lib/blob-storage";
import { getHiddenAuthorIds } from "@/lib/eligibility";
import { prisma } from "@/lib/prisma";
import { afterKeyset, decodeCursor, decodeOffset, encodeCursor, encodeOffset } from "@/server/http/cursor";
import { ApiError } from "@/server/http/errors";
import { callWebRoute, loadWebUser, throwIfWebFailed } from "@/server/http/web-bridge";
import type { FeedPage } from "@/server/schemas/content";
import type { ExploreHome, PersonHit, PersonHitPage, SearchPeopleQuery, SearchSuggestions, TagHit, TagPage } from "@/server/schemas/explore";
import { loadWebPosts, toFeedItems } from "./content-mapping";
import { visibleToViewerIdSql } from "@/lib/post-visibility";
import { suggestedPeople } from "./getting-started";

/**
 * Explore and search for the app. Everything reuses the website's own rules: the trending rank
 * (TrendingScore, the same list the website's Trending Now reads), who is shown (Circle and Author
 * accounts only, never banned, deactivated, blocked or muted people) and which posts are visible
 * (published, not flagged). Matching is a plain case-insensitive "contains"; the text-search index
 * from migration 20261217000019 keeps it fast.
 */

/** Lets the text the person typed be matched literally by LIKE. */
function likeEscape(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function cleanTag(raw: string): string {
  return raw.trim().replace(/^#+/, "").toLowerCase();
}

/**
 * Published, not flagged, author is a normal visible person and not hidden from the viewer, and
 * the viewer may see it (lib/post-visibility). `viewerId` null = shared numbers (tag counts),
 * which count public posts only.
 */
function visiblePosts(hidden: number[], viewerId: number | null) {
  return Prisma.sql`p.status = 'published' AND p.flagged = false
    AND u.banned = false AND u."deactivatedAt" IS NULL
    AND NOT (p."userId" = ANY(${hidden}::int[]))
    ${visibleToViewerIdSql(viewerId)}`;
}

async function hiddenFor(userId: number): Promise<number[]> {
  return Array.from(await getHiddenAuthorIds(userId));
}

// ─── Tags ────────────────────────────────────────────────────────────────────

/** Post counts for exact tags (those with none are left out). */
async function countsOf(tags: string[], hidden: number[]): Promise<Map<string, number>> {
  if (tags.length === 0) return new Map();
  const rows = await prisma.$queryRaw<{ tag: string; posts: number }[]>`
    SELECT lower(t) AS tag, count(DISTINCT p.id)::int AS posts
    FROM "Post" p JOIN "User" u ON u.id = p."userId", unnest(p.tags) t
    WHERE ${visiblePosts(hidden, null)} AND lower(t) = ANY(${tags}::text[])
    GROUP BY lower(t)`;
  return new Map(rows.map((row) => [row.tag, row.posts]));
}

/** Tags that start with [prefix], or the most used ones when [prefix] is empty. */
async function tagsStartingWith(prefix: string, take: number, hidden: number[]): Promise<TagHit[]> {
  const pattern = `${likeEscape(prefix)}%`;
  return prisma.$queryRaw<TagHit[]>`
    SELECT lower(t) AS tag, count(DISTINCT p.id)::int AS posts
    FROM "Post" p JOIN "User" u ON u.id = p."userId", unnest(p.tags) t
    WHERE ${visiblePosts(hidden, null)} AND length(trim(t)) > 0 AND lower(t) LIKE ${pattern}
    GROUP BY lower(t)
    ORDER BY posts DESC, tag ASC
    LIMIT ${take}`;
}

async function trendingTopics(hidden: number[]): Promise<TagHit[]> {
  const stored = await prisma.trendingTopicScore.findMany({ where: { scope: "GLOBAL" }, orderBy: { score: "desc" }, take: 10, select: { tag: true } });
  const tags = stored.map((row) => cleanTag(row.tag)).filter(Boolean);
  const counts = await countsOf(tags, hidden);
  const ranked = tags.flatMap((tag) => (counts.has(tag) ? [{ tag, posts: counts.get(tag)! }] : []));
  // The worker has not run (a new install): fall back to the most used tags.
  return ranked.length > 0 ? ranked : tagsStartingWith("", 10, hidden);
}

export async function searchTags(userId: number, text: string): Promise<{ items: TagHit[] }> {
  return { items: await tagsStartingWith(cleanTag(text), 15, await hiddenFor(userId)) };
}

// ─── Explore home ────────────────────────────────────────────────────────────

export async function exploreHome(userId: number): Promise<ExploreHome> {
  const user = await loadWebUser(userId);
  const [topics, answer, people] = await Promise.all([
    hiddenFor(userId).then(trendingTopics),
    callWebRoute(user, (await import("@/app/api/explore/trending/route")).GET, { path: "/api/explore/trending", query: { limit: 12, scope: "local" } }),
    suggestedPeople(userId, 10),
  ]);
  throwIfWebFailed(answer);
  const ids: number[] = (answer.json?.posts ?? []).map((post: { id: number }) => post.id);
  const trending = await toFeedItems(userId, await loadWebPosts(ids));
  return { topics, trending, people };
}

// ─── People ──────────────────────────────────────────────────────────────────

/** Titles are free text: a role is a word in it. "other" means none of the known words. */
const ROLE_WORDS = ["creator", "founder", "investor", "entrepreneur", "ceo"] as const;
const titleHas = (word: string): Prisma.UserWhereInput => ({ title: { contains: word, mode: "insensitive" } });

function roleFilter(role: SearchPeopleQuery["role"]): Prisma.UserWhereInput | null {
  if (role === "any") return null;
  if (role === "other") return { NOT: { OR: ROLE_WORDS.map(titleHas) } };
  return titleHas(role);
}

type PeopleOptions = {
  q?: string;
  kind: "individual" | "company" | "all";
  role: SearchPeopleQuery["role"];
  followed: boolean;
  offset: number;
  limit: number;
};

async function queryPeople(userId: number, options: PeopleOptions): Promise<{ items: PersonHit[]; total: number }> {
  const [hidden, companyRows, followRows] = await Promise.all([
    getHiddenAuthorIds(userId),
    prisma.circleUpgradeRequest.findMany({ where: { accountType: "COMPANY", status: "APPROVED" }, select: { userId: true } }),
    options.followed ? prisma.userFollow.findMany({ where: { followerId: userId }, select: { followingId: true } }) : Promise.resolve([]),
  ]);
  const companyIds = [...new Set(companyRows.map((row) => row.userId))];

  const and: Prisma.UserWhereInput[] = [];
  const text = options.q?.trim().replace(/^@/, "");
  if (text) and.push({ OR: [{ name: { contains: text, mode: "insensitive" } }, { handle: { contains: text, mode: "insensitive" } }] });
  // Companies are Circle accounts with an approved Company upgrade; an Author is always a person.
  if (options.kind === "company") and.push({ role: "CIRCLE", id: { in: companyIds } });
  if (options.kind === "individual") and.push({ OR: [{ role: "AUTHOR" }, { id: { notIn: companyIds } }] });
  // Role words describe a person, so they are not applied to companies.
  const role = options.kind === "company" ? null : roleFilter(options.role);
  if (role) and.push(role);
  if (options.followed) and.push({ id: { in: followRows.map((row) => row.followingId) } });

  const where: Prisma.UserWhereInput = {
    deactivatedAt: null,
    banned: { not: true },
    role: { in: ["CIRCLE", "AUTHOR"] },
    id: { notIn: [...hidden, userId] },
    AND: and,
  };
  const [rows, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: [{ followersCount: "desc" }, { id: "desc" }],
      skip: options.offset,
      take: options.limit,
      select: { id: true, name: true, handle: true, avatar: true, title: true, verified: true, isPremium: true, role: true, followersCount: true },
    }),
    prisma.user.count({ where }),
  ]);

  const following = new Set(
    (await prisma.userFollow.findMany({ where: { followerId: userId, followingId: { in: rows.map((row) => row.id) } }, select: { followingId: true } })).map((row) => row.followingId),
  );
  const companies = new Set(companyIds);
  const items = rows.map((row) => ({
    id: row.id,
    name: row.name,
    handle: row.handle,
    avatarUrl: blobStorageService.resolveMediaUrl(row.avatar) || null,
    title: row.title?.trim() || null,
    verified: row.verified,
    isPremium: row.isPremium,
    role: String(row.role),
    company: row.role === "CIRCLE" && companies.has(row.id),
    followers: row.followersCount,
    following: following.has(row.id),
  }));
  return { items, total };
}

export async function searchPeople(userId: number, query: SearchPeopleQuery): Promise<PersonHitPage> {
  const offset = decodeOffset(query.cursor);
  const { items, total } = await queryPeople(userId, { ...query, offset, limit: query.limit });
  const next = offset + items.length;
  return { items, nextCursor: next < total ? encodeOffset(next) : null, total };
}

// ─── Stories ─────────────────────────────────────────────────────────────────

/** Stories and Circle posts whose title, text or tags contain [text], newest first. */
export async function searchStories(userId: number, query: { q: string; cursor?: string; limit: number }): Promise<FeedPage> {
  const after = decodeCursor(query.cursor);
  const hidden = await hiddenFor(userId);
  const pattern = `%${likeEscape(query.q.trim().replace(/^#/, ""))}%`;
  const keyset = after
    ? Prisma.sql`AND (p."createdAt" < ${after.at} OR (p."createdAt" = ${after.at} AND p.id < ${after.id}))`
    : Prisma.empty;
  const rows = await prisma.$queryRaw<{ id: number; createdAt: Date }[]>`
    SELECT p.id, p."createdAt"
    FROM "Post" p JOIN "User" u ON u.id = p."userId"
    WHERE ${visiblePosts(hidden, userId)}
      AND (p.title ILIKE ${pattern} OR p.content ILIKE ${pattern} OR p.description ILIKE ${pattern}
           OR array_to_string(p.tags, ' ') ILIKE ${pattern})
      ${keyset}
    ORDER BY p."createdAt" DESC, p.id DESC
    LIMIT ${query.limit + 1}`;
  const page = rows.slice(0, query.limit);
  const last = page[page.length - 1];
  return {
    items: await toFeedItems(userId, await loadWebPosts(page.map((row) => row.id))),
    nextCursor: rows.length > query.limit && last ? encodeCursor({ at: last.createdAt, id: last.id }) : null,
  };
}

// ─── Suggestions while typing ────────────────────────────────────────────────

export async function searchSuggestions(userId: number, text: string): Promise<SearchSuggestions> {
  const hidden = await hiddenFor(userId);
  const [tags, people, titles] = await Promise.all([
    tagsStartingWith(cleanTag(text), 5, hidden),
    queryPeople(userId, { q: text, kind: "all", role: "any", followed: false, offset: 0, limit: 4 }),
    prisma.post.findMany({
      where: {
        type: "ARTICLE",
        status: "published",
        flagged: false,
        title: { contains: text.trim(), mode: "insensitive" },
        userId: { notIn: hidden },
        user: { banned: false, deactivatedAt: null },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 8,
      select: { title: true },
    }),
  ]);
  const phrases = [...new Set(titles.map((row) => row.title?.trim()).filter((title): title is string => !!title))].slice(0, 3);
  return { tags, people: people.items, phrases };
}

// ─── Tag page ────────────────────────────────────────────────────────────────

export async function tagPage(userId: number, rawTag: string, query: { sort: "top" | "latest"; cursor?: string; limit: number }): Promise<TagPage> {
  const tag = cleanTag(rawTag);
  if (!tag || tag.length > 60) throw new ApiError("NOT_FOUND", "This tag isn't here any more.");
  const hidden = await hiddenFor(userId);
  const visible = visiblePosts(hidden, userId);
  const tagged = Prisma.sql`EXISTS (SELECT 1 FROM unnest(p.tags) t WHERE lower(t) = ${tag})`;

  const [totals, ids] = await Promise.all([
    prisma.$queryRaw<{ posts: number; people: number }[]>`
      SELECT count(*)::int AS posts,
             count(DISTINCT p."userId") FILTER (WHERE p."createdAt" > NOW() - INTERVAL '7 days')::int AS people
      FROM "Post" p JOIN "User" u ON u.id = p."userId"
      WHERE ${visible} AND ${tagged}`,
    query.sort === "latest" ? latestIds(visible, tagged, query) : topIds(visible, tagged, query),
  ]);
  const { rows, nextCursor } = ids;
  return {
    tag,
    posts: totals[0]?.posts ?? 0,
    people: totals[0]?.people ?? 0,
    items: await toFeedItems(userId, await loadWebPosts(rows)),
    nextCursor,
  };
}

type Page = { rows: number[]; nextCursor: string | null };

async function latestIds(visible: Prisma.Sql, tagged: Prisma.Sql, query: { cursor?: string; limit: number }): Promise<Page> {
  const after = decodeCursor(query.cursor);
  const keyset = after
    ? Prisma.sql`AND (p."createdAt" < ${after.at} OR (p."createdAt" = ${after.at} AND p.id < ${after.id}))`
    : Prisma.empty;
  const rows = await prisma.$queryRaw<{ id: number; createdAt: Date }[]>`
    SELECT p.id, p."createdAt"
    FROM "Post" p JOIN "User" u ON u.id = p."userId"
    WHERE ${visible} AND ${tagged} ${keyset}
    ORDER BY p."createdAt" DESC, p.id DESC
    LIMIT ${query.limit + 1}`;
  const page = rows.slice(0, query.limit);
  const last = page[page.length - 1];
  return { rows: page.map((row) => row.id), nextCursor: rows.length > query.limit && last ? encodeCursor({ at: last.createdAt, id: last.id }) : null };
}

/** Top is the trending rank (TrendingScore), then newest; a rank can move between pages, so it pages by position. */
async function topIds(visible: Prisma.Sql, tagged: Prisma.Sql, query: { cursor?: string; limit: number }): Promise<Page> {
  const offset = decodeOffset(query.cursor);
  const rows = await prisma.$queryRaw<{ id: number }[]>`
    SELECT p.id
    FROM "Post" p JOIN "User" u ON u.id = p."userId"
    LEFT JOIN "TrendingScore" ts ON ts."postId" = p.id
    WHERE ${visible} AND ${tagged}
    ORDER BY COALESCE(ts.score, 0) DESC, p."createdAt" DESC, p.id DESC
    OFFSET ${offset} LIMIT ${query.limit + 1}`;
  const page = rows.slice(0, query.limit);
  return { rows: page.map((row) => row.id), nextCursor: rows.length > query.limit ? encodeOffset(offset + query.limit) : null };
}
