-- "X liked your comment": a notification of its own, so the bell and the push can say so and open
-- the comment. Additive; older app versions show an unknown kind as a plain notice.
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'COMMENT_LIKE';
