# Rollback

## A bad release on the VPS

Run **Build and Deploy** with the previous version (the **Before** value in the
last run's summary). The image and the compose file of that version are used
again; nothing is rebuilt.

Settings and secrets come from the branch you run on, so revert a bad setting
there first.

**Migrations are not undone.** The old code runs on the new schema, which is why
every migration must be backward compatible. If one destroyed data, restore a
backup ([backups.md](backups.md)).

## A failed deploy

- *Migration failed:* the old containers are still running. Fix and release a new
  version.
- *Not healthy:* `docker logs albiz-vps-albiz-app-1`, then roll back.

## Back to Vercel after the cutover

Easy only **before** users write data on the VPS.

1. Set `CRON_ENABLED=false` and redeploy (or `docker stop albiz-vps-albiz-cron-1`).
2. Point DNS back to Vercel.
3. Unpause the Vercel project and enable the **Drain job queue** workflow.

After users have written to the VPS database, going back means copying that data
back to the old database first (the [database move](database-move.md) steps in
reverse), with the site stopped. Decide within hours of the cutover, not days.
