# Settings and secrets

- `deploy/<env>.env`: plain settings, committed to git.
- `deploy/<env>.secrets`: **names only**. The values are secrets of the GitHub
  environment of the same name.

Copy current values from the Vercel project settings. Vercel cannot show
variables marked *Sensitive*: take those from their source. The last run of the
**Deploy to Vercel** workflow lists the names Vercel has, without values.

Two rules: a value with `$`, `#` or spaces goes in single quotes
(`FIREBASE_SERVICE_ACCOUNT='{...}'`, on one line); a setting you do not use is
commented out, never left empty.

## Build-time (public, written into the image)

`NEXT_PUBLIC_` + `ALLOWED_DOMAINS`, `APPLE_BUNDLE_ID`, `FIREBASE_API_KEY`,
`FIREBASE_APP_ID`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_MEASUREMENT_ID`,
`FIREBASE_MESSAGING_SENDER_ID`, `FIREBASE_PROJECT_ID`,
`FIREBASE_STORAGE_BUCKET`, `FIREBASE_VAPID_KEY`, `REALTIME_ENABLED`,
`SOCKET_URL`.

Anyone can read these in the browser. Changing one needs a new version.

## Secrets

| Name | Needed | What it is |
|---|---|---|
| `POSTGRES_PASSWORD` | bundled database | New: `openssl rand -hex 32` (letters and digits only) |
| `STACK_DATABASE_URL`, `STACK_DIRECT_URL` | outside database | Connection strings |
| `AUTH_SECRET`, `NEXTAUTH_SECRET` | yes | **Same as Vercel**, or everyone is signed out. If Vercel has only one, delete the other line |
| `AUTH_CODE_SECRET` | yes | `openssl rand -hex 32`, one per environment. Hashes emailed sign-in codes |
| `MOBILE_AUTH_SECRET` | yes | `openssl rand -hex 32`, one per environment (32 characters or more). Signs the mobile app's tokens |
| `ADMIN_AUTH_SECRET` | yes | `openssl rand -hex 32`, one per environment (32 characters or more), not shared with another secret. Signs the admin's own sign-in cookie. Without it nobody can sign in to `/admin`; changing it signs every admin out |
| `CRON_SECRET` | yes | `openssl rand -hex 32` |
| `SOCKET_AUTH_SECRET`, `REALTIME_INTERNAL_SECRET` | realtime | `openssl rand -hex 32` each |
| `AZURE_STORAGE_CONNECTION_STRING` | yes | Uploads and media |
| `FIREBASE_SERVICE_ACCOUNT` | yes | Push and sign-in |
| `SMTP_USER`, `SMTP_PASS` | yes | Email (`NIA_MAIL_USER`, `NIA_MAIL_PASSWORD` also work) |
| `NIA_API_KEY` | yes | AI features |
| `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN`, `INSTAGRAM_APP_SECRET` | social | Meta |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `GOOGLE_MAPS_SERVER_API_KEY`, `LINKEDIN_CLIENT_SECRET`, `TWITTER_CLIENT_SECRET`, `TELEGRAM_BOT_TOKEN` | if used | |
| `HEALTHCHECK_PING_URL` | optional | Cron monitor |
| `BACKUP_UPLOAD_URL`, `BACKUP_PING_URL` | recommended | See [backups.md](backups.md) |

**Do not set `VERCEL_TOKEN`, `VERCEL_PROJECT_ID` or `VERCEL_TEAM_ID` on the VPS.**
Custom domains would be registered with Vercel, which no longer serves the site.

## Plain settings

Stack (read by compose):

| Name | Default | What it is |
|---|---|---|
| `COMPOSE_PROFILES` | none | `bundled-db`, `realtime`, `backup`, `admin`, `api` |
| `APP_HOST_PORT`, `REALTIME_HOST_PORT`, `DB_HOST_PORT` | 3030, 3031, 5436 | Ports on 127.0.0.1 |
| `ADMIN_HOST_PORT`, `API_HOST_PORT` | 3032, 3033 | Ports of the admin and phone API containers ([admin-split.md](admin-split.md)) |
| `APP_PORTAL` | `all` | What the website container answers: `all` (everything, as before) or `web` (website only, once the admin and api containers run) |
| `ADMIN_URL` | the website address | The admin's own address, used in password-reset emails. Set it when the admin has its own host |
| `REDIS_VERSION`, `REDIS_MAXMEMORY` | 7, 128mb | The bundled Redis. Its address is set by compose |
| `POSTGRES_VERSION`, `POSTGRES_DB`, `POSTGRES_USER` | 16, albiz, albiz | Bundled database and backup tool. Never change the version on an existing volume; 18+ needs a different volume path |
| `DB_POOL_MAX` | 10 | Database connections of the app |
| `CRON_ENABLED` | false | Scheduled jobs |
| `PUSH_ENV` | `prod` for a production build, else `dev` | `dev`, `staging` or `prod`. Stamped on every push; the web worker and the mobile apps ignore a push from another environment. Set it on every deployment (Vercel preview: `staging`) |
| `BACKUP_SCHEDULE`, `BACKUP_KEEP_DAYS` | `30 2 * * *`, 7 | UTC |
| `APPLE_TEAM_ID` | empty | 10-character Apple Team ID. With `NEXT_PUBLIC_APPLE_BUNDLE_ID` it fills `/.well-known/apple-app-site-association`, so links open the iPhone app. Empty = the file is valid and lists no app |
| `ANDROID_CERT_SHA256`, `ANDROID_APP_PACKAGE` | empty, `com.albizmedia.app` | Comma-separated SHA-256 fingerprints of the upload key and Play's app-signing key. They fill `/.well-known/assetlinks.json` so links open the Android app. Empty = `[]`. Both are set after the apps exist in App Store Connect and Play Console |

App:

- Addresses: `APP_URL`, `NEXTAUTH_URL`, `AUTH_URL`, `ALLOWED_DOMAINS`
- Storage: `AZURE_STORAGE_CONTAINER`, `AZURE_MAX_FILE_SIZE`,
  `AZURE_MAX_VIDEO_FILE_SIZE`, `AZURE_SAS_CACHE_HOURS`,
  `AZURE_SAS_EXPIRY_HOURS`, `AZURE_UPLOAD_ATTEMPTS`,
  `AZURE_UPLOAD_BACKOFF_SECONDS`
- Email, all `SMTP_`: `HOST`, `PORT`, `SECURE`, `REQUIRE_TLS`, `FROM`,
  `FROM_NAME`, `FROM_SYSTEM`, `FROM_NAME_SYSTEM`, `FROM_BRAND`,
  `FROM_NAME_BRAND`, `FROM_SUPPORT`, `FROM_NAME_SUPPORT`, `REPLY_TO`,
  `UNSUBSCRIBE_MAILTO`, `ALLOWED_SENDERS`, `POOL`, `MAX_CONNECTIONS`,
  `MAX_MESSAGES`, `RATE_DELTA`, `RATE_LIMIT`, `CONNECTION_TIMEOUT`,
  `GREETING_TIMEOUT`, `SOCKET_TIMEOUT`
- Integrations: `META_APP_ID`, `INSTAGRAM_APP_ID`, `LINKEDIN_CLIENT_ID`,
  `TWITTER_CLIENT_ID`, `NIA_BASE_URL`, `NIA_TRANSLATE_MODEL`
- Live updates: `REALTIME_PUBLIC_URL`, the WebSocket address the phone app opens
  (`wss://albizmedia.com/ws`, the nginx `/ws` location). Needed in production when
  `REALTIME_ENABLED=true`; without it the app is told live updates are off and keeps
  using pushes and refresh-on-return.
- Behaviour: `REALTIME_ENABLED`, `PASSWORD_BREACH_CHECK`, `PLATFORM_ORIGIN_LAT`,
  `PLATFORM_ORIGIN_LNG`, `DB_CONNECT_TIMEOUT_MS`, `JOB_SEND_CONCURRENCY`,
  `REC_FLAG_*`

Set by compose, do not add: `DATABASE_URL`, `DIRECT_URL`,
`REALTIME_INTERNAL_URL`, `REALTIME_PORT`, `NODE_ENV`.
