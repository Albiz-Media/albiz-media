# Deploying Albiz Media on a VPS

Vercel stays live until the [cutover](cutover.md). Everything here runs beside it.

| Guide | When |
|---|---|
| [server-setup.md](server-setup.md) | Once per server |
| [environment.md](environment.md) | Filling in settings and secrets |
| [database-move.md](database-move.md) | Copying the current data |
| [backups.md](backups.md) | Backups and the restore test |
| [admin-split.md](admin-split.md) | Admin and phone API on their own addresses |
| [cutover.md](cutover.md) | Moving the domain from Vercel |
| [rollback.md](rollback.md) | Something went wrong |

## What runs

One image, built from [the Dockerfile](../../Dockerfile), and [docker-compose.yml](../../docker-compose.yml):

| Service | Job | Port on the server (production) |
|---|---|---|
| `albiz-app` | The website and API (and, until the split is on, the admin and phone API too) | 127.0.0.1:3030 |
| `albiz-admin` | The admin only. Optional (`admin`), see [admin-split.md](admin-split.md) | 127.0.0.1:3032 |
| `albiz-api` | The phone app's API only. Optional (`api`) | 127.0.0.1:3033 |
| `albiz-redis` | Shared counters and caches between the app containers. Always on | none (Docker network only) |
| `albiz-migrate` | Applies database migrations, then exits | |
| `albiz-cron` | Calls `/api/cron` every minute, `/api/cron/daily` at 03:00 UTC | |
| `albiz-db` | Postgres. Optional (`bundled-db`) | 127.0.0.1:5436 |
| `albiz-realtime` | WebSockets. Optional (`realtime`), off today | 127.0.0.1:3031 |
| `albiz-backup` | Nightly `pg_dump`. Optional (`backup`) | |

Optional services are switched on with `COMPOSE_PROFILES` in `deploy/<env>.env`.
Turning one off later does not stop its container: `docker rm -f` it once.

**The database can be any PostgreSQL 16 or newer.** For one outside this stack,
remove `bundled-db` and add the secrets `STACK_DATABASE_URL` (the app) and
`STACK_DIRECT_URL` (migrations and backups: a direct connection, not a
transaction pooler; the same value when there is no pooler).

Redis is part of the stack and always on (`REDIS_URL` is set by compose, do not
put it in the settings). The app containers share the sign-in lockouts, rate
limits and caches through it; if it is down they fall back to memory and log it.
Its data is kept in the `albiz_redis` volume.

## Releasing

**Actions → Build and Deploy → Run workflow**: environment and version.

| Change | What to do |
|---|---|
| Code | Run with a new version |
| Plain setting | Edit `deploy/<env>.env`, merge, run with the running version (not rebuilt) |
| Secret | Edit it in GitHub, run with the running version |
| `NEXT_PUBLIC_*` | Edit `deploy/<env>.env`, run with a **new** version |
| Roll back | Run with the older version ([rollback.md](rollback.md)) |

Migrations must be backward compatible: a rollback does not undo them.
GitHub shows the **Run workflow** button only once the workflow file is on `main`.
Production builds from `main` only.

## GitHub settings (DevOps)

Create the environments `vps-development` and `vps-production`
(**Settings → Environments**). They are separate from the ones Vercel uses.

| Name | Kind | Value |
|---|---|---|
| `DEPLOY_DIR` | Variable | Stack directory on the server, e.g. `/opt/albiz-vps` |
| `COMPOSE_PROJECT_NAME` | Variable | `albiz-vps` (production), `albiz-vps-dev` (development) |
| `ALLOW_NEW_STACK` | Variable | `true` for the first deploy only, then delete it |
| `APP_URL` | Variable, optional | Shown on the deployment |
| `HEALTHCHECK_URLS` | Variable, optional | e.g. `https://albizmedia.com/api/health` |
| `HEALTH_TIMEOUT` | Variable, optional | Seconds, default 300 |
| `DEPLOY_MODE` | Variable, optional | `local` (default: runner on the server) or `ssh` |
| `SSH_PRIVATE_KEY`, `SSH_HOST`, `SSH_USER`, `SSH_KNOWN_HOSTS`, `SSH_PORT` | Secrets / variable | `ssh` mode only |
| Everything in `deploy/<env>.secrets` | Secrets | See [environment.md](environment.md) |

Repository variable `DEPLOY_RUNNER` (optional): which runner builds and deploys.
Default `["self-hosted","albiz-<environment>"]`; set `["ubuntu-latest"]` to use
GitHub's runners together with `DEPLOY_MODE=ssh`.

## Health

`GET /api/health` answers 200 while the app reaches the database, 503 when not:

```json
{"status":"ok","database":"ok","cron":{"status":"ok","minute":{"ageSeconds":12,"ok":true},"daily":null}}
```

`cron.status`: `ok`, `stalled` (no run for 5 minutes), `never` (enabled, not run
yet) or `off` (`CRON_ENABLED` is not `true`). A stalled scheduler does not make
the answer 503, so watch for the word `stalled` in your uptime monitor, or set
`HEALTHCHECK_PING_URL` (healthchecks.io style): the app pings it after each run,
and `<url>/fail` after a failed one.

## Run it on your own machine

Uses the `.env` in the project, plus a throwaway database in its own volume.
It never touches the database your `.env` points at.

```bash
export POSTGRES_PASSWORD=$(openssl rand -hex 32)   # keep the same shell
export COMPOSE_PROFILES=bundled-db
export APP_URL=http://localhost:3030 NEXTAUTH_URL=http://localhost:3030
export CRON_ENABLED=true
docker compose up --build
curl http://localhost:3030/api/health
docker compose down -v                             # removes the throwaway data
```

The container runs in production mode with your `.env`, so email
(`EMAIL_MODE=console` is ignored there), Azure and other services are **real**.
Use test addresses only. Keep about 15 GB of disk free for a build: the image
is under 1 GB, but Docker's build cache is large.
