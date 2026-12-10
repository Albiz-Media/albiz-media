-- Removes only the placeholder added by 20260416101236, so the next migration can add the
-- real column. A column without the placeholder mark (any existing database) is left alone.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_attribute a
             WHERE a.attrelid = to_regclass('"Post"') AND a.attname = 'createdAt' AND NOT a.attisdropped
               AND col_description(a.attrelid, a.attnum) = 'migration placeholder') THEN
    ALTER TABLE "Post" DROP COLUMN "createdAt";
  END IF;
END $$;
