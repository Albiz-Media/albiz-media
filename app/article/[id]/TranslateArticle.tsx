"use client";

import Image from "next/image";
import Link from "next/link";
import { sanitizeHtml } from "@/lib/html-sanitize";
import { useContentTranslation } from "@/app/lib/useContentTranslation";
import { Avatar } from "@/app/components/Avatar";

interface Author {
  name: string;
  handle: string | null;
  avatar: string | null;
  title: string | null;
}

// Renders everything from the title through the end of the body — the whole
// translatable span of the Article/News detail page — as one client
// component, so a single Translate action covers title, description, and
// body together. The surrounding Server Component (page.tsx) keeps the tags
// row and footer link, which aren't part of the translatable content.
export function TranslateArticle({
  postId,
  title,
  description,
  paragraphs,
  author,
  date,
  coverImage,
}: {
  postId: number;
  title: string | null;
  description: string | null;
  paragraphs: string[];
  author: Author | null;
  date: string;
  coverImage: string | null;
}) {
  const isHtmlBody = paragraphs.length === 1 && paragraphs[0].startsWith("<");

  const { state, translated, showTranslated, isTranslatable, handleTranslate, toggleOriginal, isRtl } = useContentTranslation(
    "article",
    postId,
    {
      title: title ?? undefined,
      description: description ?? undefined,
      paragraphs: isHtmlBody ? paragraphs.map((p) => ({ html: p })) : paragraphs,
    }
  );

  const displayTitle = showTranslated ? translated?.title ?? title : title;
  const displayDescription = showTranslated ? translated?.description ?? description : description;
  const displayParagraphs = showTranslated
    ? paragraphs.map((p, i) => translated?.[`paragraph:${i}`] ?? p)
    : paragraphs;

  return (
    <>
      {/* Title */}
      <h1 className="text-3xl font-bold text-foreground leading-tight mb-4" dir={isRtl ? "rtl" : undefined}>{displayTitle}</h1>

      {/* Subtitle/description */}
      {displayDescription && (
        <p className="text-lg text-muted-strong leading-relaxed mb-6" dir={isRtl ? "rtl" : undefined}>{displayDescription}</p>
      )}

      {/* Author + date */}
      <div className="mb-8 pb-8 border-b border-subtle">
        <p className="text-xs font-medium text-muted mb-3">Written By</p>
        <Link href={author?.handle ? `/author/${author.handle}` : "/"} className="flex items-center gap-3 group">
          <Avatar
            src={author?.avatar}
            name={author?.name ?? "Albiz"}
            size={40}
            className="ring-1 ring-border"
          />
          <div>
            <p className="text-sm font-semibold text-foreground group-hover:text-accent transition-colors">{author?.name ?? "Albiz"}</p>
            {author?.title && <p className="text-xs text-muted">{author.title}</p>}
          </div>
        </Link>
        <p className="text-xs text-muted mt-3">{date}</p>
      </div>

      {/* Cover image */}
      {coverImage && (
        <div className="rounded-2xl overflow-hidden mb-8 aspect-video relative bg-card">
          <Image
            src={coverImage}
            alt={title ?? ""}
            fill
            className="object-cover"
            sizes="(max-width: 768px) 100vw, 768px"
            priority
            quality={90}
          />
        </div>
      )}

      {/* Body — HTML from TipTap (original or translated, structure preserved) or plain paragraphs */}
      {isHtmlBody ? (
        <div
          className="ProseMirror text-body text-base leading-7"
          dir={isRtl ? "rtl" : undefined}
          dangerouslySetInnerHTML={{ __html: sanitizeHtml(showTranslated ? translated?.[`paragraph:0`] ?? paragraphs[0] : paragraphs[0]) }}
        />
      ) : (
        <div className="space-y-5" dir={isRtl ? "rtl" : undefined}>
          {displayParagraphs.map((p, i) => (
            <p key={i} className="text-body text-base leading-[1.8]">{p}</p>
          ))}
        </div>
      )}

      {isTranslatable && (
        <div className="mt-4">
          {showTranslated ? (
            <button onClick={toggleOriginal} className="text-xs text-muted hover:text-muted-strong transition-colors">
              Show original
            </button>
          ) : (
            <button
              onClick={handleTranslate}
              disabled={state === "loading"}
              className="text-xs text-muted hover:text-muted-strong transition-colors disabled:opacity-60"
            >
              {state === "loading" ? "Translating…" : "Translate"}
            </button>
          )}
        </div>
      )}
    </>
  );
}
