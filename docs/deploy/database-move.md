# Moving the database

Changing the connection string only points the app at another database. The
**data** has to be copied. Do it once as a rehearsal, and again at the
[cutover](cutover.md).

The README says production is on Supabase; confirm before starting.

## Before

On the current database, run `select version();`. The new one must be the same
major version or newer. If it is newer than 16, set `POSTGRES_VERSION` in
`deploy/<env>.env` before the first deploy.

## Copy

**1. Dump**, on any machine with a `pg_dump` at least as new as the source.
Use the direct connection, not the pooler. Only the `public` schema is taken:
Supabase's own schemas stay behind.

```bash
pg_dump -Fc -n public --no-owner --no-privileges -d "$SOURCE_DIRECT_URL" -f albiz.dump
pg_restore --list albiz.dump | head
```

**2. Copy** it to the server (`scp albiz.dump deploy@server:`).

**3. Restore.** This replaces everything in the new database. Check twice which
server and project you are on.

```bash
P=albiz-vps                      # COMPOSE_PROJECT_NAME
docker stop $P-albiz-app-1 $P-albiz-cron-1
# The dump creates the schema itself, so the empty one has to go first.
docker exec $P-albiz-db-1 psql -U albiz -d albiz -c 'DROP SCHEMA public CASCADE;'
docker exec -i $P-albiz-db-1 pg_restore -U albiz -d albiz \
  --no-owner --no-privileges --exit-on-error --single-transaction < albiz.dump
docker start $P-albiz-app-1 $P-albiz-cron-1
```

For a database outside the stack, run the same `psql` and `pg_restore` against
its direct URL.

If the restore stops on a missing role `anon` or `authenticated` (Supabase
policies), create them and run it again:
`CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN;`

**4. Compare row counts** on both sides; the two lists must match.

```sql
select table_name,
       (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I',
        table_schema, table_name), false, true, '')))[1]::text::bigint as rows
from information_schema.tables
where table_schema = 'public'
order by table_name;
```

**5.** Delete the dump files. They contain all user data.

Uploaded files are in Azure Blob Storage and do not move.
