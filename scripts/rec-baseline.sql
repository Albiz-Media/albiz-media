-- Task 0.3: read-only baseline for the recommendation work.
-- SELECT statements only; no writes. Run manually against the intended
-- database (psql -f scripts/rec-baseline.sql), off-peak if it is production.
-- Record the output in docs/ before Phase 2 starts.

BEGIN READ ONLY;

-- Row counts of the tables the plan reads or extends
SELECT 'Post' AS t, count(*) FROM "Post"
UNION ALL SELECT 'Short', count(*) FROM "Short"
UNION ALL SELECT 'PostLike', count(*) FROM "PostLike"
UNION ALL SELECT 'ShortLike', count(*) FROM "ShortLike"
UNION ALL SELECT 'UserFollow', count(*) FROM "UserFollow"
UNION ALL SELECT 'PostImpression', count(*) FROM "PostImpression"
UNION ALL SELECT 'PostEngagement', count(*) FROM "PostEngagement"
UNION ALL SELECT 'ShortWatchEvent', count(*) FROM "ShortWatchEvent"
UNION ALL SELECT 'PostShareEvent', count(*) FROM "PostShareEvent";

-- Share of Shorts with tags / country (D9)
SELECT count(*) AS shorts,
       count(*) FILTER (WHERE cardinality(tags) > 0) AS with_tags,
       count(*) FILTER (WHERE "countryCode" IS NOT NULL) AS with_country
FROM "Short";

-- Share of Posts with tags
SELECT count(*) AS posts,
       count(*) FILTER (WHERE cardinality(tags) > 0) AS with_tags
FROM "Post";

-- Like counter drift (stored vs real) on Posts (D3)
SELECT count(*) AS posts_with_drift
FROM "Post" p
LEFT JOIN (SELECT "postId", count(*) AS c FROM "PostLike" GROUP BY "postId") l ON l."postId" = p.id
WHERE p."likesCount" <> COALESCE(l.c, 0);

-- Follower counter drift (stored vs real) (D4)
SELECT count(*) AS users_with_drift
FROM "User" u
LEFT JOIN (SELECT "followingId", count(*) AS c FROM "UserFollow" GROUP BY "followingId") f ON f."followingId" = u.id
WHERE u."followersCount" <> COALESCE(f.c, 0);

-- Counters that nothing writes (should all be zero if truly unwritten)
SELECT sum("commentsCount") AS comments_sum, sum("sharesCount") AS shares_sum, sum("viewsCount") AS views_sum FROM "Post";

-- NOTE: interest-to-tag match rate needs the UserInterest table layout;
-- add it once its columns are confirmed (not guessed here).

ROLLBACK;
