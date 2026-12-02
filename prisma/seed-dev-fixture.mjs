/**
 * Local development fixture.
 *
 * Why this exists: the local database had 12 users and zero content, which is
 * the single reason ~73 audited features were unverifiable (see
 * docs/phase-completion-plan.md, "Start here" items 1 and 2). This script adds
 * the three missing roles and enough real content to exercise the feed,
 * articles, the editorial workflow, stories, shorts, messaging and engagement.
 *
 * Differences from prisma/seed.ts — read before running either:
 *   - prisma/seed.ts is DESTRUCTIVE. It begins with deleteMany() across ~22
 *     tables including User, so running it wipes existing accounts.
 *   - This script is ADDITIVE and IDEMPOTENT. It deletes nothing, upserts
 *     where a unique key exists, and exits early if it has already run.
 *
 * It also never writes a plaintext password (unlike prisma/seed.ts:46, audit
 * finding SEC-1/SEC-3). Passwords are scrypt-hashed in the same
 * `${hash}.${salt}` format as app/lib/auth-crypto.ts.
 *
 * Usage:
 *   node prisma/seed-dev-fixture.mjs
 *   DEV_SEED_PASSWORD=... node prisma/seed-dev-fixture.mjs
 *   node prisma/seed-dev-fixture.mjs --force     # re-seed content again
 */

import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt);
const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL;
const force = process.argv.includes("--force");

// ─── Safety guards ───────────────────────────────────────────────────────────

if (!connectionString) {
  throw new Error("Set DIRECT_URL or DATABASE_URL to your local development database.");
}
const dbHost = new URL(connectionString).hostname;
if (!new Set(["localhost", "127.0.0.1", "::1"]).has(dbHost)) {
  throw new Error(`Refusing to seed a non-local database (${dbHost}).`);
}
if (process.env.NODE_ENV === "production") {
  throw new Error("Refusing to seed when NODE_ENV=production.");
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

// Generated unless supplied, so no credential is ever committed to the repo.
const devPassword = process.env.DEV_SEED_PASSWORD || `dev-${randomBytes(9).toString("base64url")}`;
const passwordWasGenerated = !process.env.DEV_SEED_PASSWORD;

async function hashPassword(value) {
  const salt = randomBytes(16).toString("hex");
  const hash = await scryptAsync(value, salt, 64);
  return `${Buffer.from(hash).toString("hex")}.${salt}`;
}

const SENTINEL_SLUG = "dev-fixture-article-published";
const now = new Date();
const dayMs = 86_400_000;
const ago = (days) => new Date(now.getTime() - days * dayMs);
const ahead = (ms) => new Date(now.getTime() + ms);
const dateStr = (d) =>
  d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
const timeStr = (d) =>
  d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });

async function main() {
  const existing = await prisma.post.findUnique({ where: { slug: SENTINEL_SLUG }, select: { id: true } });
  if (existing && !force) {
    console.log("Fixture already present (found slug %s). Nothing to do.", SENTINEL_SLUG);
    console.log("Re-run with --force to add another round of content.");
    return;
  }

  // ─── 1. The three missing roles ────────────────────────────────────────────
  console.log("1/9  Role users (AUTHOR, EDITOR, UPLOADER)…");
  const hashed = await hashPassword(devPassword);
  const roleSpecs = [
    {
      email: "author-dev@albizmedia.test", handle: "devauthor", name: "Dev Author",
      role: "AUTHOR", title: "Staff Writer", canPost: true,
      bio: "Development fixture account for the author studio.",
    },
    {
      email: "editor-dev@albizmedia.test", handle: "deveditor", name: "Dev Editor",
      role: "EDITOR", title: "Section Editor", canPost: false,
      bio: "Development fixture account for the editor workspace.",
    },
    {
      email: "uploader-dev@albizmedia.test", handle: "devuploader", name: "Dev Uploader",
      role: "UPLOADER", title: "Video Producer", canPost: true,
      bio: "Development fixture account for the uploader workspace.",
    },
  ];

  const roleUsers = {};
  for (const spec of roleSpecs) {
    const user = await prisma.user.upsert({
      where: { email: spec.email },
      update: { role: spec.role, canPost: spec.canPost, verified: true, emailVerified: now },
      create: {
        name: spec.name,
        handle: spec.handle,
        email: spec.email,
        password: hashed,
        title: spec.title,
        avatar: "",
        role: spec.role,
        verified: true,
        emailVerified: now,
        canPost: spec.canPost,
        bio: spec.bio,
        joinedDate: "November 2026",
        lastSeenAt: now,
      },
    });
    roleUsers[spec.role] = user;
    console.log("      %s  id=%d  @%s", spec.role.padEnd(8), user.id, user.handle);
  }

  const author = roleUsers.AUTHOR;
  const editor = roleUsers.EDITOR;
  const uploader = roleUsers.UPLOADER;

  // Existing CIRCLE members author most of the feed content.
  const circle = await prisma.user.findMany({
    where: { role: "CIRCLE" }, select: { id: true, name: true, handle: true }, orderBy: { id: "asc" },
  });
  const normal = await prisma.user.findFirst({ where: { role: "NORMAL" }, select: { id: true } });
  if (circle.length === 0) throw new Error("No CIRCLE users found — expected the base seed to have run.");

  // ─── 2. Article sections + editor assignment ──────────────────────────────
  // The editor queue filters on sectionId IN (editor's assigned sections) AND
  // assignedEditorId = editor. Without both, the queue renders empty.
  console.log("2/9  Article sections and editor assignment…");
  const sections = {};
  for (const s of [
    { slug: "technology", name: "Technology", color: "#3B82F6" },
    { slug: "business", name: "Business", color: "#F59E0B" },
  ]) {
    sections[s.slug] = await prisma.articleSection.upsert({
      where: { slug: s.slug },
      update: {},
      create: { slug: s.slug, name: s.name, color: s.color, description: `${s.name} desk`, active: true },
    });
  }
  for (const [slug, section] of Object.entries(sections)) {
    const already = await prisma.editorSectionAssignment.findFirst({
      where: { editorId: editor.id, sectionId: section.id }, select: { id: true },
    });
    if (!already) {
      await prisma.editorSectionAssignment.create({
        data: { editorId: editor.id, sectionId: section.id, canPublish: slug === "technology" },
      });
    }
  }

  // ─── 3. Articles across the editorial state machine ───────────────────────
  console.log("3/9  Articles across every workflow status…");
  const articleSpecs = [
    { slug: SENTINEL_SLUG, status: "published", title: "How India's UPI is reshaping global payments",
      tags: ["Fintech", "Business", "Technology"], section: "business", days: 2 },
    { slug: "dev-fixture-article-published-2", status: "published", title: "The settlement layer nobody talks about",
      tags: ["Fintech", "Business"], section: "business", days: 4 },
    { slug: "dev-fixture-article-published-3", status: "published", title: "What a regulator checks before signing",
      tags: ["Policy", "Business"], section: "business", days: 6 },
    { slug: "dev-fixture-article-published-4", status: "published", title: "Inference costs are falling faster than anyone modelled",
      tags: ["AI", "Technology"], section: "technology", days: 1 },
    { slug: "dev-fixture-article-submitted", status: "submitted", title: "Draft: the open-rails consortium explained",
      tags: ["Fintech"], section: "business", days: 0 },
    { slug: "dev-fixture-article-under-review", status: "under_review", title: "Under review: edge inference in production",
      tags: ["AI", "Technology"], section: "technology", days: 0 },
    { slug: "dev-fixture-article-revision", status: "revision_requested", title: "Needs revision: the data-residency question",
      tags: ["Policy", "Technology"], section: "technology", days: 1 },
    { slug: "dev-fixture-article-approved", status: "approved", title: "Approved: what the next payments standard must fix",
      tags: ["Fintech", "Policy"], section: "business", days: 1 },
    { slug: "dev-fixture-article-scheduled", status: "scheduled", title: "Scheduled: the quarter in enterprise AI",
      tags: ["AI", "Business"], section: "technology", days: 0, publishAt: ahead(2 * 3600_000) },
    { slug: "dev-fixture-article-draft", status: "draft", title: "Draft notes: interviewing the Northwind founders",
      tags: ["Startups"], section: "business", days: 0 },
    { slug: "dev-fixture-article-rejected", status: "rejected", title: "Rejected: unsourced claims about rail adoption",
      tags: ["Fintech"], section: "business", days: 3 },
  ];

  const paragraphsFor = (title) => [
    `${title} — opening paragraph from the development fixture. This text exists so the article route, its metadata, and the reading experience can be exercised with real stored content rather than an empty state.`,
    "Seven central banks now settle retail transactions on rails derived from the original specification, and a further four have signed letters of intent this quarter alone. The pattern of who joins, and who conspicuously does not, says more about domestic banking politics than about the technology.",
    "This paragraph gives the page enough body copy to check typography, line length and the engagement controls underneath it.",
  ];

  const createdArticles = [];
  for (const spec of articleSpecs) {
    const createdAt = ago(spec.days);
    const data = {
      userId: author.id,
      type: "ARTICLE",
      title: spec.title,
      description: `${spec.title}. Development fixture article.`,
      content: null,
      date: dateStr(createdAt),
      time: timeStr(createdAt),
      image: null,
      tags: spec.tags,
      status: spec.status,
      slug: spec.slug,
      seoDescription: `${spec.title} — fixture article for local verification.`,
      sectionId: sections[spec.section].id,
      assignedEditorId: spec.status === "draft" ? null : editor.id,
      publishAt: spec.publishAt ?? null,
      createdAt,
      language: "en",
      contentScope: "GLOBAL",
    };
    const post = await prisma.post.upsert({
      where: { slug: spec.slug }, update: data, create: data,
    });
    await prisma.articleContent.upsert({
      where: { postId: post.id },
      update: { paragraphs: paragraphsFor(spec.title) },
      create: { postId: post.id, paragraphs: paragraphsFor(spec.title) },
    });
    createdArticles.push({ ...post, status: spec.status });
  }
  console.log("      %d articles (%s)", createdArticles.length,
    [...new Set(articleSpecs.map(a => a.status))].join(", "));

  // ─── 4. Feed posts by CIRCLE members ──────────────────────────────────────
  console.log("4/9  Feed posts…");
  const postSpecs = [
    { body: "Seven central banks now settle retail payments on rails derived from UPI. The interesting part is who did not join, and the reason they give when asked directly.", tags: ["Fintech", "Business"], hours: 2 },
    { body: "Shipped the thing. Six weeks of work, 40 lines of actual diff, and most of that was deleting a cache nobody needed.", tags: ["Technology"], hours: 7 },
    { body: "Hiring note: the strongest signal in a portfolio is not the polish, it is whether the candidate can explain why they removed something.", tags: ["Startups", "Business"], hours: 20 },
    { body: "Inference cost per million tokens has dropped by roughly an order of magnitude in eighteen months. Most roadmaps still assume last year's prices.", tags: ["AI", "Technology"], hours: 28 },
    { body: "Unpopular view: your design system is not a component library. It is the agreement about what the components mean.", tags: ["Design", "Technology"], hours: 40 },
    { body: "The quiet export nobody tracks: payment standards. We keep measuring hardware and software, and miss the rulebooks.", tags: ["Policy", "Fintech"], hours: 52 },
    { body: "Reading week. Three papers on retrieval, one on evaluation, and a very long complaint about benchmark contamination.", tags: ["AI", "Science"], hours: 66 },
    { body: "Small thing that improved our review culture more than any process change: the author writes the first comment, explaining what they are least sure about.", tags: ["Technology", "Business"], hours: 80 },
  ];

  const createdPosts = [];
  for (let i = 0; i < postSpecs.length; i++) {
    const spec = postSpecs[i];
    const poster = circle[i % circle.length];
    const createdAt = new Date(now.getTime() - spec.hours * 3600_000);
    const post = await prisma.post.create({
      data: {
        userId: poster.id,
        type: "POST",
        content: spec.body,
        date: dateStr(createdAt),
        time: timeStr(createdAt),
        tags: spec.tags,
        status: "published",
        createdAt,
        language: "en",
        contentScope: "GLOBAL",
      },
    });
    createdPosts.push(post);
  }
  console.log("      %d posts by %d CIRCLE members", createdPosts.length, Math.min(circle.length, postSpecs.length));

  // ─── 5. Likes and comments, with counters kept consistent ─────────────────
  console.log("5/9  Likes and comments…");
  const likeTargets = [...createdPosts, ...createdArticles.filter(a => a.status === "published")];
  let likeRows = 0;
  for (const post of likeTargets) {
    // Everyone except the post's own author may like it (the like route
    // rejects self-likes, so seeding one would be inconsistent with runtime).
    const likers = circle.filter(u => u.id !== post.userId).slice(0, 3 + (post.id % 4));
    for (const liker of likers) {
      await prisma.postLike.upsert({
        where: { postId_userId: { postId: post.id, userId: liker.id } },
        update: {},
        create: { postId: post.id, userId: liker.id },
      }).catch(() => { });
      likeRows++;
    }
    const count = await prisma.postLike.count({ where: { postId: post.id } });
    await prisma.post.update({
      where: { id: post.id },
      data: { likesCount: count, likes: String(count) },
    });
  }

  let commentRows = 0;
  for (const post of createdPosts.slice(0, 4)) {
    const commenter = circle.find(u => u.id !== post.userId) ?? circle[0];
    const parent = await prisma.postComment.create({
      data: { postId: post.id, userId: commenter.id, text: "This matches what we saw internally. Do you have the breakdown by region?" },
    });
    const replier = circle.find(u => u.id !== commenter.id && u.id !== post.userId) ?? circle[1];
    await prisma.postComment.create({
      data: { postId: post.id, userId: replier.id, parentId: parent.id, text: "Seconding this — the regional split is the whole story." },
    });
    commentRows += 2;
    const total = await prisma.postComment.count({ where: { postId: post.id } });
    await prisma.post.update({
      where: { id: post.id },
      data: { commentsCount: total, comments: String(total) },
    });
  }
  console.log("      %d likes, %d comments (incl. nested replies)", likeRows, commentRows);

  // ─── 6. Follow graph ──────────────────────────────────────────────────────
  // Gives the Following feed something to show, and produces the mutual-follow
  // counts that the suggested-profiles surface displays.
  console.log("6/9  Follow graph…");
  const followPairs = [];
  const followers = [normal?.id, author.id, editor.id, uploader.id].filter(Boolean);
  for (const followerId of followers) {
    for (const target of circle.slice(0, 5)) followPairs.push([followerId, target.id]);
  }
  for (let i = 0; i < circle.length; i++) {
    for (let j = 1; j <= 2; j++) {
      const target = circle[(i + j) % circle.length];
      if (target.id !== circle[i].id) followPairs.push([circle[i].id, target.id]);
    }
  }
  let followRows = 0;
  for (const [followerId, followingId] of followPairs) {
    const res = await prisma.userFollow.upsert({
      where: { followerId_followingId: { followerId, followingId } },
      update: {},
      create: { followerId, followingId },
    }).catch(() => null);
    if (res) followRows++;
  }
  // Keep the denormalised counters on User in step with the graph.
  for (const u of [...circle, ...Object.values(roleUsers), ...(normal ? [{ id: normal.id }] : [])]) {
    const [followersCount, followingCountInt] = await Promise.all([
      prisma.userFollow.count({ where: { followingId: u.id } }),
      prisma.userFollow.count({ where: { followerId: u.id } }),
    ]);
    await prisma.user.update({
      where: { id: u.id },
      data: { followersCount, followingCountInt, followers: String(followersCount), followingCount: String(followingCountInt) },
    });
  }
  console.log("      %d follow edges, counters recomputed", followRows);

  // ─── 7. Stories (unexpired) ───────────────────────────────────────────────
  console.log("7/9  Stories…");
  const storyOwners = circle.slice(0, 3);
  let storyRows = 0;
  for (let i = 0; i < storyOwners.length; i++) {
    await prisma.story.create({
      data: {
        userId: storyOwners[i].id,
        imageUrl: `https://picsum.photos/seed/albiz-story-${i + 1}/1080/1920`,
        textOverlay: ["Shipping today", "Behind the scenes", "Three things I learned"][i],
        textColor: "#ffffff",
        visibility: "public",
        status: "published",
        createdAt: ago(0),
        expiresAt: ahead(20 * 3600_000),
      },
    });
    await prisma.user.update({ where: { id: storyOwners[i].id }, data: { hasStory: true } });
    storyRows++;
  }
  console.log("      %d stories, expiring in ~20h", storyRows);

  // ─── 8. Shorts ────────────────────────────────────────────────────────────
  console.log("8/9  Shorts…");
  const shortSpecs = [
    { title: "What a central bank checks before joining a payment network", owner: uploader.id, tags: ["Fintech", "Policy"] },
    { title: "Sixty seconds on retrieval evaluation", owner: uploader.id, tags: ["AI"] },
    { title: "The one chart that explains inference pricing", owner: circle[0].id, tags: ["AI", "Technology"] },
    { title: "Why we deleted our cache", owner: circle[1 % circle.length].id, tags: ["Technology"] },
  ];
  let shortRows = 0;
  for (let i = 0; i < shortSpecs.length; i++) {
    const s = shortSpecs[i];
    await prisma.short.create({
      data: {
        title: s.title,
        description: "Development fixture short.",
        // Public-domain sample asset: no Azure Blob credential needed locally.
        videoUrl: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
        thumbnailUrl: `https://picsum.photos/seed/albiz-short-${i + 1}/720/1280`,
        format: "vertical",
        status: "published",
        userId: s.owner,
        tags: s.tags,
        contentScope: "GLOBAL",
        publishedAt: ago(i),
        createdAt: ago(i),
      },
    });
    shortRows++;
  }
  console.log("      %d published shorts", shortRows);

  // ─── 9. Conversations and messages ────────────────────────────────────────
  // One row per side, keyed (participantId, userId): participantId owns the
  // row, userId is the other person, and `fromMe` is relative to the owner.
  console.log("9/9  Conversations and messages…");
  const threads = [
    { a: circle[0].id, b: circle[1 % circle.length].id, lines: [
      ["a", "Did you see the consortium announcement this morning?"],
      ["b", "Just read it. Four signatories is more than I expected."],
      ["a", "Same. I think the interesting one is the abstention."],
      ["b", "Agreed — want to co-write something on it this week?"],
    ]},
    { a: normal?.id ?? circle[2 % circle.length].id, b: circle[0].id, lines: [
      ["a", "Really enjoyed the piece on settlement rails."],
      ["b", "Thank you — the regional data took a while to get right."],
      ["a", "It showed. Any plans to cover the policy angle?"],
    ]},
  ];

  let convoRows = 0, messageRows = 0;
  for (const t of threads) {
    if (!t.a || !t.b || t.a === t.b) continue;
    const last = t.lines[t.lines.length - 1];
    const stamp = timeStr(now);

    for (const side of ["a", "b"]) {
      const ownerId = side === "a" ? t.a : t.b;
      const otherId = side === "a" ? t.b : t.a;
      const convo = await prisma.conversation.upsert({
        where: { participantId_userId: { participantId: ownerId, userId: otherId } },
        update: { lastMessage: last[1], time: stamp },
        create: {
          participantId: ownerId,
          userId: otherId,
          lastMessage: last[1],
          time: stamp,
          unreadCount: side === "b" ? 1 : 0,
          online: false,
        },
      });
      convoRows++;

      const already = await prisma.message.count({ where: { conversationId: convo.id } });
      if (already > 0) continue;
      for (let i = 0; i < t.lines.length; i++) {
        const [speaker, text] = t.lines[i];
        const senderId = speaker === "a" ? t.a : t.b;
        const sentAt = new Date(now.getTime() - (t.lines.length - i) * 7 * 60_000);
        await prisma.message.create({
          data: {
            conversationId: convo.id,
            fromMe: senderId === ownerId,
            text,
            time: timeStr(sentAt),
            senderId,
            status: "sent",
            msgIndex: i,
            createdAt: sentAt,
          },
        });
        messageRows++;
      }
    }
  }
  console.log("      %d conversation rows (2 per thread), %d messages", convoRows, messageRows);

  // ─── Summary ──────────────────────────────────────────────────────────────
  console.log("\nDone.\n");
  console.log("Role accounts (all share one password):");
  for (const spec of roleSpecs) console.log("  %s  %s", spec.email.padEnd(32), spec.role);
  if (passwordWasGenerated) {
    console.log("\n  password: %s", devPassword);
    console.log("  (generated — set DEV_SEED_PASSWORD to choose your own; nothing is written to the repo)");
  } else {
    console.log("\n  password: taken from DEV_SEED_PASSWORD");
  }
}

main()
  .then(async () => { await prisma.$disconnect(); })
  .catch(async (e) => {
    console.error("\nSeed failed:", e);
    await prisma.$disconnect();
    process.exit(1);
  });
