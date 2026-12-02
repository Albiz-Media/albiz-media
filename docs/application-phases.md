# Albiz Media — Codebase Modules and Phase Guide

## 1. Purpose and scope

This document maps the `albiz-media` application into modules and submodules for project walkthroughs and presentations. It is based on a static inspection of the repository: routes, API handlers, Prisma models, service libraries, workers, and the project README.

**The repository does not contain a current product requirements document (PRD) or approved roadmap.** The phases below are therefore a practical grouping inferred from the codebase; they are not official delivery phase numbers. A module being present in code does not mean its feature has passed acceptance testing or is enabled in production.

Scope is the main `albiz-media` Next.js application. Other directories in the workspace are separate Git repositories and are not assumed to be part of its runtime architecture.

## 2. Codebase snapshot

| Area | Observed in repository |
|---|---:|
| Next.js App Router page files | 54 |
| API route handlers | 203 |
| Prisma data models | 94 |
| Prisma migration directories | 34 |
| Background worker modules | 13 |
| Main application | Next.js, React, TypeScript |
| Data layer | PostgreSQL with Prisma |
| Authentication | NextAuth.js JWT sessions, credentials, Firebase sign-in paths |
| Media | Azure Blob Storage integration |
| Native shells | Capacitor Android and iOS |
| Deployment documented by project | Vercel |

The local database was checked during this review: all 94 Prisma model tables were present, all 34 local migrations were applied, and no failed or unfinished migration records were found. This only describes the local database at the time of that check; production was not inspected.

## 3. Status meanings

- **Implemented in code** — routes, screens, models, or services are present. Runtime behavior and acceptance are not implied.
- **Partially implemented / pending** — the code explicitly shows an incomplete screen or a disabled/inactive feature path.
- **Configuration dependent** — code exists, but needs service credentials, provider setup, or environment-specific settings.
- **Needs product / release confirmation** — repository evidence alone cannot establish intended scope, production readiness, or acceptance.

## 4. Application architecture at a glance

```text
Browser / Capacitor mobile WebView
            │
            ▼
Next.js App Router
  ├─ Member, public, author, editor, uploader and admin screens
  ├─ 203 API route handlers
  ├─ Shared authentication, service and ranking libraries
  └─ Background workers / cron entry points
            │
            ├─ PostgreSQL through Prisma
            ├─ Azure Blob Storage
            ├─ Firebase Auth / Cloud Messaging
            ├─ SMTP email, Redis, Stripe, AI and social providers
            └─ Vercel deployment and domain provisioning
```

## 5. Phases, modules, and submodules

### Phase 0 — Platform foundation and data layer

**Status: Implemented in code.**

#### Modules and submodules

- **Application framework**
  - Next.js App Router and React client/server pages
  - Shared root providers and layouts
  - Route-level and global error boundaries
- **Database access**
  - PostgreSQL connection and Prisma client singleton
  - Prisma schema, migrations, seed scripts, and background-job data
  - Local migration workflow through Prisma CLI
- **Shared libraries**
  - Caching, Redis integration, pagination, URL/media validation
  - HTML sanitization, rate limiting, abuse detection, audit/activity logging

#### Data areas represented

Users and sessions; posts and articles; social graph; messaging; stories and shorts; editorial workflow; notifications; analytics; ads; jobs; domains; billing; audit and verification.

#### Open items

- Local migration state was checked; production migration state and schema parity remain unverified.
- The migration workflow was changed during this work to remove automatic edits to Prisma migration history. Future migration failures should be investigated and resolved from actual database state.

**Code locations:** `app/layout.tsx`, `app/providers.tsx`, `lib/prisma.ts`, `prisma/schema.prisma`, `prisma/migrations/`.

---

### Phase 1 — Authentication, onboarding, and account security

**Status: Implemented in code; Firebase-backed paths are configuration dependent.**

#### Modules and submodules

- **Sign-in**
  - Email and password credentials
  - Firebase credential exchange
  - Google and Apple sign-in helpers
- **Account lifecycle**
  - Signup and invite acceptance
  - Email verification and resend
  - Forgot-password and password reset
  - Deactivate/reactivate account behavior
- **Security**
  - JWT session callbacks and session-version invalidation
  - Two-factor enable, confirm, disable, and status endpoints
  - Ban checks, rate limiting, password verification
- **Authorization**
  - Role-aware access for NORMAL, CIRCLE, AUTHOR, EDITOR, UPLOADER, and ADMIN workflows
  - Permission and role-permission data models

#### API families

`/api/auth/*`, `/api/verification-request`, `/api/admin/invites`, `/api/admin/permissions`.

#### Open items

- `NEXT_PUBLIC_FIREBASE_PROJECT_ID` is blank in the current local `.env`. Firebase sign-in and push-related flows need the correct project configuration before they can be exercised locally.
- Confirm production Firebase settings, OAuth provider enablement, and authorized domains with the service owner.

**Code locations:** `auth.ts`, `auth.config.ts`, `app/auth/`, `lib/firebase-client.ts`, `lib/google-signin.ts`, `lib/apple-signin.ts`.

---

### Phase 2 — Member profiles and social graph

**Status: Implemented in code.**

#### Modules and submodules

- **Profiles**
  - Current-user profile and editable profile fields
  - Public profile pages and profile cards
  - Experience, education, skills, interests, custom tabs, highlights
  - Profile social links and public posts
- **Relationships**
  - Follow and unfollow
  - Followers/following lists and suggested users
  - Block and mute controls
- **Circle membership**
  - Circle member and feed screens
  - Circle upgrade request and approval/rejection flows
  - Circle welcome state

#### API families

`/api/users/*`, `/api/user/profile`, `/api/follow/*`, `/api/block`, `/api/user/mute`, `/api/circle/*`, `/api/circle-upgrade/*`.

#### Data models

`User`, `UserFollow`, `BlockedUser`, `UserMute`, `UserExperience`, `UserEducation`, `UserSkill`, `UserInterest`, `UserCustomTab`, `UserHighlight`, and Circle upgrade models.

#### Open items

- No explicit profile/social backlog was found in the main app documentation. Product acceptance criteria for visibility and account lifecycle should be confirmed.

**Code locations:** `app/(main)/[handle]/`, `app/(main)/profile/`, `app/p/[handle]/`, `app/(main)/circle/`.

---

### Phase 3 — Posts, articles, and publishing workflow

**Status: Implemented in code.**

#### Modules and submodules

- **Post publishing**
  - Create, edit, delete, and view posts
  - Attach media, tags, and location
  - Draft/published state and audience visibility paths
- **Article publishing**
  - Rich-text article authoring
  - Article sections, slugs, metadata, and content records
  - Author drafts, article lists, and public article pages
- **Engagement**
  - Likes, comments, nested comments, saves, shares, and impressions
  - Reports and not-interested signals
- **Editorial workflow**
  - Editor assignments, queues, review, notes, scheduling, publishing, and unscheduling
  - Workflow presets and activity tracking

#### API families

`/api/posts/*`, `/api/editor/*`, `/api/author/*`, `/api/admin/posts`, `/api/admin/sections`, `/api/admin/workflow-presets`.

#### Data models

`Post`, `ArticleContent`, `ArticleSection`, `WorkflowPreset`, `PostLike`, `PostComment`, `SavedPost`, `PostShareEvent`, `PostImpression`, `EditorSectionAssignment`, `EditorNote`, and `EditorActivity`.

#### Open items

- The code has substantial workflow surfaces, but no current PRD or workflow sign-off checklist was found. Confirm approval stages and permissions with the product owner.

**Code locations:** `app/(main)/`, `app/article/[id]/`, `app/authors/`, `app/editor/`, `app/api/posts/`, `app/api/editor/`.

---

### Phase 4 — Feed, search, and content discovery

**Status: Implemented in code; recommendation quality needs product verification.**

#### Modules and submodules

- **Home feed**
  - For You, Local, Following, Trending, News, and topic-oriented modes
  - Cursor/page loading, impressions, seen-post handling
- **Ranking and personalization**
  - Engagement history, creator affinity, recency, geography, social proof
  - Diversity and source interleaving
- **Explore**
  - People, companies, trending, and categorized content views
- **Search and topics**
  - User search and suggestions
  - Hashtag lookup/search
  - Trending topics and topic preferences
  - Places autocomplete/details and geo detection
- **Translation and language**
  - Content translation endpoint and cached translations
  - Locale/language-region preferences

#### API families

`/api/feed`, `/api/posts`, `/api/explore/*`, `/api/users/search`, `/api/hashtag/*`, `/api/topics`, `/api/trending`, `/api/geo/*`, `/api/places/*`, `/api/translate`, `/api/locale`, `/api/interests`.

#### Open items

- No explicit post-feed backlog was identified. Ranking relevance, cold-start behavior, and discovery outcomes require product measurement/acceptance.
- External AI, maps, or translation behavior depends on provider settings and keys.

**Code locations:** `app/(main)/page.tsx`, `app/(main)/explore/`, `app/(main)/hashtag/`, `app/lib/algorithm/`, `lib/translation-service.ts`.

---

### Phase 5 — Stories and short videos

**Status: Core feature surfaces implemented; advanced shorts ranking is pending.**

#### Modules and submodules

- **Stories**
  - Create/view stories and track views/likes
  - Polls and question responses
  - Sticker editing, mentions, hashtags, locations, links, and music
  - Story insights and profile highlights
- **Short videos**
  - Shorts feed and playback
  - Upload, assignment, review, schedule, and publish
  - Likes, saves, comments, watch events, and analytics
  - Thumbnail generation and scheduled publishing workers
- **Music**
  - Music categories and search
  - Admin music library

#### API families

`/api/stories/*`, `/api/shorts/*`, `/api/uploader/*`, `/api/music/*`, `/api/admin/shorts/*`, `/api/admin/music`.

#### Data models

`Story`, `StoryView`, `StoryLike`, `StoryPollVote`, `StoryQuestionResponse`, `MusicTrack`, `Short`, `ShortLike`, `SavedShort`, `ShortComment`, `ShortWatchEvent`, and `ShortActivity`.

#### Confirmed pending work

- Shorts ranking code labels watch-completion, fast-skip, loop, and save ranking as a later phase. The configured weights are zero until the underlying data is considered reliable. Current ranking therefore does not use those behavior signals.
- Confirm watch-event collection quality and decide when it is safe to turn on behavior-based weights.

**Code locations:** `app/(main)/stories/`, `app/(main)/shorts/`, `app/uploader/`, `lib/workers/thumbnail-worker.ts`, `lib/workers/scheduled-short-publisher.ts`, `app/lib/algorithm/shorts/`.

---

### Phase 6 — Messaging, notifications, and social inbox

**Status: Implemented in code; delivery integrations are configuration dependent.**

#### Modules and submodules

- **Direct messaging**
  - Conversation list, message history, search, typing state
  - Read/saved message states and conversation clear operations
  - Message sync and deduplication support
- **Notifications**
  - In-app notification list and alert management
  - Push token registration and service-worker handling
  - Email notifications and campaign delivery
- **Connected social inbox**
  - OAuth connect/callback and webhook entry points by platform
  - Social connections, threads, messages, avatars, sync reliability
- **Outbound email operations**
  - Campaigns, templates, recipients, logs, suppression, unsubscribe

#### API families

`/api/conversations/*`, `/api/messages/*`, `/api/notifications`, `/api/alerts/*`, `/api/user/device`, `/api/social/*`, `/api/admin/campaigns/*`, `/api/email/unsubscribe`.

#### Open items / dependencies

- Firebase configuration is incomplete locally; push and Firebase-based sign-in need the right project values to be tested.
- SMTP and each social platform integration require valid provider credentials, app configuration, and (where applicable) webhook setup.
- Verify which connected-social platforms are active for this product and what permissions have been approved.

**Code locations:** `app/(main)/messages/`, `app/(main)/notifications/`, `app/lib/useChat.ts`, `app/lib/use-push-notifications.ts`, `lib/social-auth.ts`, `lib/social-sync.ts`, `lib/workers/`.

---

### Phase 7 — Author, editor, and uploader operations

**Status: Implemented in code.**

#### Modules and submodules

- **Author Studio**
  - Create articles, manage drafts and published articles
  - Author settings and analytics
  - Suggestions and AI-assisted writing endpoint
- **Editor workspace**
  - Queue, review screen, assigned sections, activity, analytics, preferences, reusable note templates
  - Schedule, publish, or return content through workflow APIs
- **Uploader workspace**
  - Create and manage shorts
  - My-shorts list, channel settings, and analytics
- **Admin coordination**
  - Invite/assign authors, editors, and uploaders
  - Review short-video and article work

#### API families

`/api/author/*`, `/api/editor/*`, `/api/uploader/*`, `/api/admin/authors`, `/api/admin/editors`, `/api/admin/shorts/*`, `/api/admin/uploaders` (UI route; related admin API family present).

#### Open items

- Confirm role-by-role permissions and handoff rules against the intended editorial operating model.
- AI writing depends on Nia AI gateway configuration (`NIA_API_KEY`); availability and policy are environment dependent.

**Code locations:** `app/authors/`, `app/author/`, `app/editor/`, `app/uploader/`, `lib/editor-workflow.ts`, `lib/editor-assignment.ts`.

---

### Phase 8 — Admin, safety, and platform operations

**Status: Broad admin and safety modules implemented in code.**

#### Modules and submodules

- **Admin dashboard and analytics** — system overview, audience, engagement, content, author, uploader, and activity data.
- **User and access management** — users, roles, permissions, invites, verification, bans/deactivation.
- **Content operations** — news, sections, approvals, reports, editor assignments, shorts moderation.
- **Growth operations** — ad campaigns, creatives, placement zones, analytics, email/push campaigns.
- **Platform settings** — domains, music library, admin notifications, jobs, system health, maintenance.
- **Safety and accountability** — abuse/rate limits, block/mute, reports, audit and activity logs.

#### API families

The `/api/admin/*` family contains 58 route handlers across dashboards, users, permissions, content, approvals, analytics, ads, campaigns, domains, editors, authors, uploaders, jobs, music, notifications, and system health.

#### Open items

- Code presence does not prove the admin workflows are used or configured in production. Confirm admin permissions, operational runbooks, and owner sign-off.

**Code locations:** `app/admin/`, `app/api/admin/`, `lib/audit.ts`, `lib/abuse-detection.ts`, `lib/activity-logger.ts`.

---

### Phase 9 — Revenue, billing, and advertising

**Status: Partially implemented.**

#### Modules and submodules

- **Advertising**
  - Admin campaign/creative creation and management
  - Placement zones and targeting/settings
  - Ad serving and impression/click event tracking
- **Billing foundation**
  - Stripe customer, subscription, invoice, and webhook-event models
  - Stripe webhook endpoint
- **Member billing experience**
  - Billing appears in the member settings tab list

#### Confirmed pending work

- The member Billing settings tab currently renders a “coming soon” message. The member-facing billing/settings workflow is not complete.
- The code shows Stripe persistence and webhook surfaces, but a full member-facing checkout, subscription management, and billing support flow was not verified in the app routes reviewed. Product owners should confirm intended scope.
- Stripe behavior requires test-mode credentials and webhook configuration before end-to-end validation.

**Code locations:** `app/admin/ads/`, `app/api/ads/`, `app/api/stripe/webhook/`, `app/(main)/settings/page.tsx`, `prisma/schema.prisma`.

---

### Phase 10 — Analytics and measurement

**Status: Implemented in code across member, creator, and admin areas.**

#### Modules and submodules

- **Member analytics** — profile, audience, and post performance views.
- **Creator analytics** — author, editor, and uploader dashboards.
- **Admin analytics** — platform overview, audience/geography, content, engagement, referrals, and operational activity.
- **Event collection** — visitor logs, post impressions/engagement, short watch events, ad events, and analytics snapshots.

#### API families

`/api/analytics/*`, `/api/author/analytics`, `/api/editor/analytics`, `/api/uploader/analytics`, `/api/admin/analytics/*`, `/api/admin/system-health`.

#### Open items

- Confirm metric definitions, data retention, and expected reporting accuracy with product/analytics owners.
- Validate dashboards against real production data; code structure alone cannot establish metric correctness.

**Code locations:** `app/(main)/analytics/`, `app/authors/analytics/`, `app/editor/analytics/`, `app/uploader/analytics/`, `app/admin/analytics/`, `lib/profile-analytics.ts`.

---

### Phase 11 — Mobile, integrations, and release operations

**Status: Mobile shells and deployment paths are present; release readiness needs verification.**

#### Modules and submodules

- **Mobile app packaging** — Capacitor Android and iOS shells load the deployed web app in a WebView.
- **External services** — Firebase, Azure Blob Storage, SMTP, Redis, Stripe, AI/translation, social providers, Google Maps, and Vercel domain provisioning.
- **Background processing** — trending/topics, thumbnails, scheduled posts/shorts, social sync, push, email, domains, campaigns, alerts, and maintenance.
- **Release operations** — Prisma migrations, deployment workflow, scheduled cron routes, environment configuration.

#### Open items / dependencies

- Local Firebase configuration is incomplete; the project ID is blank.
- Production configuration and provider status were not checked.
- Confirm Android/iOS builds, auth, push, deep links, upload, and lifecycle behavior on target devices.
- Confirm production DB migration history and run the team’s full release acceptance checklist.

**Code locations:** `android/`, `ios/`, `capacitor.config.ts`, `lib/workers/`, `app/api/cron/`, `.github/workflows/deploy.yml`, `.env.example`.

## 6. API inventory by module

These counts are route-handler files grouped by the first path segment under `app/api`. They are useful for architecture scale, not feature-completion claims.

| API family | Route handlers | Main submodules |
|---|---:|---|
| Admin | 58 | Users, permissions, dashboard, analytics, content, approvals, ads, campaigns, domains, authors, editors, uploaders, jobs, notifications, music, settings |
| Auth | 14 | Credentials/session, signup, verification, reset, invites, 2FA |
| Users | 12 | Profiles, search, stats, social/profile analytics, presence, avatar, deactivation, suggestions |
| Posts | 10 | CRUD, comments, likes, impressions, reports, sharing, not-interested, liked list |
| Social | 8 | Connections, OAuth, callbacks, webhooks, threads, messages, avatars |
| Shorts | 7 | CRUD, feed, comments, likes, watch, submit/scheduling |
| Analytics | 6 | Overview, audience, reach, visits, visitors, post metrics |
| Editor | 14 | Queue, article review/actions, sections, templates, activity, analytics, preferences |
| Conversations | 5 | List/create/update, messages, typing, search, clear |
| Stories | 5 | CRUD, insights, polls, questions |
| Domain | 4 | Domain lifecycle, verification, resolution |
| Messages | 4 | Message actions, saved messages, search |
| Circle / Circle upgrade | 6 | Feed, membership, applications and admin decisions |
| Other families | 50 | Ads, alerts, author, blobs, email, explore, follow, geo, hashtags, interests, locale, music, notifications, places, settings, Stripe webhook, topics, translation, trending, upload, user devices/collections |

Total: **203 API route handlers**.

## 7. Shared service and worker inventory

### Shared services

- Authentication: `auth-upsert.ts`, `firebase-admin.ts`, `firebase-client.ts`, Google/Apple sign-in
- Storage/media: `blob-storage.ts`, `video-thumbnail.ts`, `url-validation.ts`
- Messaging/notifications: FCM send, email templates/sender, alert scheduler, workflow notifications
- Publishing/workflows: `editor-workflow.ts`, `editor-assignment.ts`, `job-queue.ts`
- Safety: `abuse-detection.ts`, `rate-limit.ts`, `html-sanitize.ts`, audit/activity logs
- Data services: Prisma, Redis/cache, pagination, profile analytics, translation, social sync
- Domain provisioning: domain service, validation, cache, SSL provider

### Background workers (13 files)

Trending, topics, thumbnails, social sync, scheduled posts, scheduled shorts, push, maintenance, email, domains, campaign push, campaign email, alerts.

Worker file presence does not establish that production schedules or queues are active; confirm cron and queue configuration with operations.

## 8. Confirmed pending work and risks

| Item | Evidence | Impact / next check |
|---|---|---|
| Billing settings screen is incomplete | Billing tab falls through to “coming soon” | Confirm scope; implement or remove/disable the entry intentionally |
| Shorts behavior signals not yet used for ranking | Phase 2 weights are zero in shorts ranking configuration | Collect/validate watch data, then product/analytics owners decide rollout |
| Local Firebase config is incomplete | `NEXT_PUBLIC_FIREBASE_PROJECT_ID` is blank in local `.env` | Obtain correct project config; local Firebase login/push tests are blocked |
| Production database state unknown | Only local DB migration/table comparison was performed | Check production migration history and schema with authorized read-only inspection |
| No current PRD or approved roadmap in main repo | Main app docs contain README/setup, not requirements/backlog | Product owner should confirm scope and acceptance criteria |
| Separate backend docs may be stale for this app | Django backend README says Phases 1–12 are in development | Do not present that as current Next.js app status without owner confirmation |
| Release readiness not demonstrated by static inspection | Integrations and mobile shells require environment/device validation | Complete acceptance, integration, and mobile checks before release claims |

## 9. Separate projects in the workspace

The workspace also contains independent repositories: a Django backend, standalone admin/frontends, Connect product frontends, and a Flutter starter. Their code and READMEs should not be merged into this application’s phase status unless the product owner confirms they are part of the current deployment architecture.

## 10. Suggested presentation summary

> “Albiz Media is organized around the member social experience, content publishing, discovery, stories and shorts, messaging, creator/editor operations, administration, analytics, and platform integrations. Most of these modules have implementation surfaces in the codebase. The clear product gaps are member billing settings and the next phase of video-behavior-based shorts ranking. Local Firebase configuration and production/release verification remain operational dependencies. These phase labels are a codebase-based presentation structure; the product owner should validate them against the official PRD.”

## 11. Key reference files

- Product and setup: `README.md`, `.env.example`, `package.json`
- Route tree: `app/` and `app/api/`
- Data schema and migrations: `prisma/schema.prisma`, `prisma/migrations/`
- Shared services: `lib/`, `app/lib/`
- Background workers: `lib/workers/`
- Deployment: `.github/workflows/deploy.yml`, `capacitor.config.ts`, `android/`, `ios/`

This was a static codebase review. Tests, production services, and mobile builds were not run as part of creating this document.
