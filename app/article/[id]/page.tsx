import { refreshArticleMedia } from "@/lib/article-media";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/app/lib/auth";
import { serializeJsonLd } from "@/lib/json-ld";
import { TranslateArticle } from "./TranslateArticle";
import { ArticleEngagement } from "./ArticleEngagement";

const APP_URL = process.env.APP_URL || "http://localhost:3000";

// ─── Fetch helper ─────────────────────────────────────────────────────────────

/**
 * Previously this had no status filter and no auth check at all — anyone who
 * knew or guessed a numeric id could read a draft, submitted, under-review,
 * or scheduled article's full content before it was ever approved (audit
 * finding C-6). Published articles remain public; everything else requires
 * the requester to be the author, the assigned reviewing editor, or an admin.
 */
async function getArticle(id: number) {
  const post = await prisma.post.findUnique({
    where: { id },
    include: { articleContent: true, user: { select: { name: true, handle: true, avatar: true, title: true } } },
  });
  if (!post || post.type !== "ARTICLE") return null;
  if (post.status === "published") return post;

  const authUser = await getAuthUser();
  if (!authUser) return null;
  const isAuthorized =
    authUser.role === "ADMIN" ||
    authUser.id === post.userId ||
    (post.assignedEditorId != null && authUser.id === post.assignedEditorId);
  if (!isAuthorized) return null;

  return post;
}

// ─── Dynamic metadata ─────────────────────────────────────────────────────────

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const resolved = await params;
  const article = await getArticle(Number(resolved.id));
  if (!article) return { title: "Article not found" };

  const title = article.title ?? "Untitled Article";
  const description = article.seoDescription ?? article.description ?? article.content?.slice(0, 160) ?? "";
  const image = article.image ?? `${APP_URL}/og-default.png`;
  const url = `${APP_URL}/article/${article.id}`;
  const authorName = article.user?.name ?? "Albiz";

  return {
    title,
    description,
    authors: [{ name: authorName }],
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      url,
      title,
      description,
      siteName: "Albiz",
      publishedTime: article.date,
      authors: [authorName],
      tags: article.tags,
      images: [{ url: image, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      site: "@albizmedia",
      title,
      description,
      images: [image],
    },
  };
}

// ─── JSON-LD structured data ──────────────────────────────────────────────────

function ArticleJsonLd({ article }: { article: NonNullable<Awaited<ReturnType<typeof getArticle>>> }) {
  const url = `${APP_URL}/article/${article.id}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: article.title ?? "",
    description: article.seoDescription ?? article.description ?? "",
    image: article.image ? [article.image] : [],
    datePublished: article.date,
    dateModified: article.date,
    url,
    author: {
      "@type": "Person",
      name: article.user?.name ?? "Albiz",
      url: article.user?.handle ? `${APP_URL}/${article.user.handle}` : APP_URL,
    },
    publisher: {
      "@type": "Organization",
      name: "Albiz",
      url: APP_URL,
      logo: { "@type": "ImageObject", url: `${APP_URL}/icon.svg` },
    },
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    keywords: article.tags.join(", "),
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
    />
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

/**
 * UX-16: viewer state and related articles for the engagement layer below.
 *
 * Everything here is best-effort. If any of it fails the article itself must
 * still render exactly as before, so the whole block is wrapped — this page is
 * the landing point for shared links and search traffic, and an engagement
 * widget is never a reason to fail it.
 */
async function getEngagementContext(article: { id: number; userId: number; tags: string[] }) {
  const empty = {
    viewerId: null as number | null,
    liked: false,
    saved: false,
    following: false,
    related: [] as Array<{
      id: number;
      title: string | null;
      image: string | null;
      tags: string[];
      user: { name: string; handle: string } | null;
    }>,
  };

  try {
    const viewer = await getAuthUser();
    const viewerId = viewer?.id ?? null;

    const [likeRow, savedRow, followRow, related] = await Promise.all([
      viewerId
        ? prisma.postLike.findFirst({ where: { postId: article.id, userId: viewerId }, select: { id: true } })
        : Promise.resolve(null),
      viewerId
        ? prisma.savedPost.findFirst({ where: { postId: article.id, userId: viewerId }, select: { id: true } })
        : Promise.resolve(null),
      viewerId && viewerId !== article.userId
        ? prisma.userFollow.findFirst({
          where: { followerId: viewerId, followingId: article.userId },
          select: { id: true },
        })
        : Promise.resolve(null),
      prisma.post.findMany({
        where: {
          id: { not: article.id },
          type: "ARTICLE",
          status: "published",
          ...(article.tags.length > 0 ? { tags: { hasSome: article.tags } } : {}),
        },
        select: {
          id: true,
          title: true,
          image: true,
          tags: true,
          user: { select: { name: true, handle: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 3,
      }),
    ]);

    return {
      viewerId,
      liked: likeRow !== null,
      saved: savedRow !== null,
      following: followRow !== null,
      related,
    };
  } catch (err) {
    console.error("[article] engagement context failed:", err);
    return empty;
  }
}

export default async function ArticlePage({ params }: { params: Promise<{ id: string }> }) {
  const resolved = await params;
  const article = await getArticle(Number(resolved.id));
  if (!article) notFound();

  const paragraphs = refreshArticleMedia(article.articleContent?.paragraphs ?? (article.content ? [article.content] : []));
  const engagement = await getEngagementContext(article);

  return (
    <>
      <ArticleJsonLd article={article} />

      <div className="h-screen overflow-y-auto bg-background">
        {/* Nav */}
        <div className="border-b border-subtle px-6 py-4 flex items-center justify-between max-w-3xl mx-auto">
          <Link href="/" className="flex items-center gap-2 text-foreground hover:opacity-70 transition-opacity">
            <svg width="24" height="21" viewBox="0 0 121 104" fill="none">
              <path d="M71.9121 20.311L59.8833 0L0 103.861H23.2838L71.9121 20.311Z" fill="#FF4444"/>
              <path d="M96.0998 62.082L83.9408 41.909L47.9848 103.861H71.9121L96.0998 62.082Z" fill="#FF4444"/>
              <path d="M120.15 103.861L108.381 83.297L96.0998 103.861H120.15Z" fill="#FF4444"/>
              <path d="M108.058 83.316L96.144 62.453L84.054 83.316L96.144 103.795L108.058 83.316Z" fill="#AF1212"/>
              <path d="M47.661 62.453L60.042 83.316L47.661 103.795L35.755 82.55L47.661 62.453Z" fill="#AF1212"/>
            </svg>
            <span className="text-sm font-semibold">Albiz</span>
          </Link>
          <Link href="/" className="text-xs text-muted hover:text-foreground transition-colors">← Feed</Link>
        </div>

        <article className="max-w-3xl mx-auto px-6 py-10">
          {/* Tags */}
          {article.tags.length > 0 && (
            <div className="flex items-center gap-2 mb-4 flex-wrap">
              {article.tags.map(tag => (
                <span key={tag} className="text-[11px] font-medium text-accent uppercase tracking-wide">{tag}</span>
              ))}
            </div>
          )}

          <TranslateArticle
            postId={article.id}
            title={article.title}
            description={article.description}
            paragraphs={paragraphs}
            author={article.user ? { name: article.user.name, handle: article.user.handle, avatar: article.user.avatar, title: article.user.title } : null}
            date={article.date}
            coverImage={article.image}
          />

          {/* UX-16: engagement layer. Previously this page ended with a single
              "Read more on Albiz" button pointing at "/" — the only action a
              reader arriving from a share or a search result could take. */}
          <ArticleEngagement
            postId={article.id}
            authorId={article.userId}
            authorName={article.user?.name ?? "this author"}
            authorHandle={article.user?.handle ?? null}
            title={article.title ?? "Albiz article"}
            shareUrl={`${APP_URL}/article/${article.id}`}
            initialLikes={article.likesCount ?? 0}
            initialLiked={engagement.liked}
            initialSaved={engagement.saved}
            initialFollowing={engagement.following}
            viewerId={engagement.viewerId}
            isOwnArticle={engagement.viewerId === article.userId}
          />

          {/* UX-16: related stories. The in-feed article view already had this
              block; the routed page — the one with a shareable URL — did not. */}
          {engagement.related.length > 0 && (
            <section className="mt-12 pt-8 border-t border-subtle">
              <h2 className="text-lg font-bold text-foreground mb-5">Related stories</h2>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {engagement.related.map((rel) => (
                  <Link key={rel.id} href={`/article/${rel.id}`} className="group flex flex-col gap-2.5">
                    <div className="w-full h-28 rounded-xl bg-subtle overflow-hidden">
                      {rel.image && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={rel.image} alt="" className="w-full h-full object-cover" />
                      )}
                    </div>
                    <h3 className="text-[15px] font-semibold leading-snug text-foreground group-hover:text-accent-on-tint transition-colors">
                      {rel.title ?? "Untitled"}
                    </h3>
                    <p className="text-[13px] text-muted">
                      {rel.user?.name ?? "Albiz"}
                      {rel.tags.length > 0 ? ` · ${rel.tags[0]}` : ""}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          )}

          <div className="mt-12 pt-8 border-t border-subtle">
            <Link
              href="/"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-accent-strong text-white text-sm font-medium hover:bg-accent-strong-hover transition-colors"
            >
              Read more on Albiz
            </Link>
          </div>
        </article>
      </div>
    </>
  );
}
