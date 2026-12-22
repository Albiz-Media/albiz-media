# Admin and phone API on their own containers

One image, one database, three containers that each answer only their own part:

| Host | Container | Port | `PORTAL` | Answers |
|---|---|---|---|---|
| `albizmedia.com` | `albiz-app` | 3030 | `web` | The website and its APIs |
| `admin.albizmedia.com` | `albiz-admin` | 3032 | `admin` | `/admin` and `/api/admin` |
| `api.albizmedia.com` | `albiz-api` | 3033 | `api` | `/api/mobile/v1` (the phone app) |

Anything else on a container is a plain **404**, so the website does not even
reveal that `/admin` exists. nginx says 404 too, before the request reaches the
container ([nginx example](../../infra/nginx/albiz.conf.example)). `/api/health`
answers on all three.

Redis (`albiz-redis`) always runs. It is what makes the containers one system:
the wrong-password pause, rate limits and the caches the admin writes are kept
there. It is only on the Docker network.

## Off until you switch it on

With `APP_PORTAL` unset the website container answers everything, admin
included, as it did before. A normal deploy therefore changes nothing. Redis
starts either way.

**One thing is needed before the next deploy, split or not:** the secret
`ADMIN_AUTH_SECRET` (`openssl rand -hex 32`, one per environment, not the same
as any other secret). Without it nobody can sign in to `/admin`. It is in
`deploy/<env>.secrets`, so the deploy stops until the secret exists.

Every admin has to sign in again at `/admin` after this change: the admin has
its own sign-in now and no longer uses the website's login.

## Switching it on

1. DNS: `admin.` and `api.` point at the server. Certificates must cover both
   names.
2. nginx: copy the three blocks from the example. Reload.
3. In `deploy/<env>.env`: add `admin,api` to `COMPOSE_PROFILES`, uncomment
   `ADMIN_HOST_PORT`, `API_HOST_PORT`, `APP_PORTAL=web`, and set `ADMIN_URL`.
4. Run **Build and Deploy** with the running version (a plain setting change).
5. Check:
   - `https://albizmedia.com/admin` → 404, and `https://albizmedia.com/api/admin/users` → 404
   - `https://admin.albizmedia.com/admin` shows the admin sign-in; `https://admin.albizmedia.com/` → 404
   - `https://api.albizmedia.com/api/mobile/v1/config` → 200; `https://api.albizmedia.com/admin` → 404
   - sign in, open a few screens, upload a picture in the news editor
6. The phone app's API address becomes `https://api.albizmedia.com` (it is a
   setting in the app, not a server change).

To go back: remove `APP_PORTAL`, run the deploy again. The website container
answers everything again; the other two containers can be removed with
`docker rm -f`.

## The admin sign-in

- Own cookie (`albiz-admin-session`), valid 7 days, with its own session list.
  A website login never opens the admin, and the other way round.
- Wrong passwords pause sign-in **for that email**: 5 wrong → 5 minutes, 10 →
  15, 15 → 30, 20 or more → 60. Kept in Redis, so it survives a restart and
  holds on every container. It clears after a correct sign-in, a password
  reset, or 24 hours.
- Two-step is optional, like for users. An admin who turned it on is asked for
  the emailed code. Admins switch it on or off themselves under **Account &
  security** (the account menu in the sidebar): on needs the emailed 6-digit
  code, off needs the password. Both are limited to 5 tries per 15 minutes and
  written to the audit log (`AUTH_2FA_ENABLE`, `AUTH_2FA_DISABLE`).
- Forgot password is on the admin address: an emailed one-hour link, only sent
  to admin accounts. Saving ends every session and clears the pause.

### An admin cannot get in

| Symptom | Do |
|---|---|
| "Sign-in is paused" | Wait, or they use **Reset your password** (it clears the pause). To clear it by hand: `docker compose exec albiz-redis redis-cli DEL "admin-pause:<email in lower case>" "admin-pause:<email in lower case>:until"` |
| Forgot the password | **Forgot password?** on the admin sign-in. The mail comes from `SMTP_*`. Nothing arrives if the account's role is not ADMIN |
| Two-step is on and the email does not arrive | Check `SMTP_*` and the mail logs first. Last resort, with the person's agreement: `UPDATE "User" SET "twoFactorEnabled" = false WHERE email = '<email>';` and ask them to turn it on again after |
| Nobody can sign in, "not configured" in the logs | `ADMIN_AUTH_SECRET` is missing or shorter than 32 characters |
| Everyone was signed out | `ADMIN_AUTH_SECRET` was changed. Sign in again |

To end all of one admin's sessions: they end them in the sessions list of their
website settings (admin sessions show there as platform `admin`), or they
change or reset the password, which ends every session.

## What is shared, and what takes a moment to follow

Shared at once (Redis): the admin pause, the website sign-in throttle, rate
limits, the cache, abuse counters, and the custom-domain lookup (removing a
domain in the admin stops it on the website immediately).

Per container, and fine: the recommendation settings, feature flags and app
configuration are read again every 60 seconds, so a change in the admin reaches
the website within a minute. A website sign-in that was ended (for example by a
password reset) can stay accepted by the website for up to 30 seconds. Admin
sessions are checked in the database on every request, with no delay.

If Redis is down the containers fall back to their own memory and log
`[redis] connection error`. Counts then stop being shared until it is back
(rate limits and the pause count per container), and nothing else breaks. Start
it again with `docker compose up -d albiz-redis`.
