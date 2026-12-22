# Cutover from Vercel

## Settle these first

- **Custom user domains stop working.** Their certificates come from Vercel's
  API today. Count the active ones in the database. If there are any, add
  automatic certificates on the VPS (for example Caddy on-demand TLS, which
  needs code work) or tell those users before moving.
- **Visitor country and city** came from Vercel's headers. Without them, feed,
  trending and ad targeting fall back to no location. Behind Cloudflare, one
  nginx line restores the country (see the nginx example).
- `vps-development` has been deployed and checked, including a
  [database move](database-move.md) rehearsal and a [restore test](backups.md).

## Rehearsal on vps-production

Deploy with `CRON_ENABLED=false` and a copy of the data, reached on a temporary
name. A copy holds **real users**: put a dummy `SMTP_HOST` in place while
testing, so nothing is emailed to them.

## The day before

- Lower the DNS TTL to 300 seconds.
- Check `AUTH_SECRET`/`NEXTAUTH_SECRET` equal Vercel's.

## Admin and phone API on their own hosts (optional, can be a separate day)

The cutover works with the website container answering everything. To give the
admin and the phone API their own addresses, follow [admin-split.md](admin-split.md)
after the cutover has settled, not in the same hour. Make sure the secret
`ADMIN_AUTH_SECRET` exists before the first deploy of this version: every admin
signs in again at `/admin` with it.

## Cutover

1. **Stop everything that writes through Vercel:** pause the Vercel project
   (this also stops its daily cron), and disable the **Drain job queue**
   workflow in GitHub Actions. Two schedulers would send emails twice.
2. **Final copy** of the database; compare row counts.
3. Set the real `SMTP_*` and `CRON_ENABLED=true`, then run **Build and Deploy**.
4. **Point DNS** for `albizmedia.com` and `www` at the server and issue the
   certificate.
5. **Check:**
   - `/api/health`: `cron.status` is `ok` after a minute
   - sign in with an existing account, upload a picture and a short video (its
     thumbnail appears: that is ffmpeg in a job)
   - password reset email arrives; a push notification arrives
   - Meta and Stripe webhooks show successful deliveries (same URLs)
   - the mobile app loads
6. Set `HEALTHCHECK_URLS` and `HEALTHCHECK_PING_URL`.

## Afterwards

Keep Vercel (paused) and the old database untouched for at least a week. Then,
in a separate change: remove `deploy.yml`, `cron-drain.yml`, `vercel.json` and
the Vercel GitHub secrets, and delete the old database after a final backup.
