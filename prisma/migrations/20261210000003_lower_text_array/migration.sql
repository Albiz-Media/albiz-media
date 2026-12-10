-- Immutable helper so topic matching can use a GIN index: lower_text_array(tags) && $aliases (plan D10).
CREATE OR REPLACE FUNCTION lower_text_array(text[]) RETURNS text[]
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$ SELECT COALESCE(array_agg(lower(x)), ARRAY[]::text[]) FROM unnest($1) AS x $$;
