# syntax=docker/dockerfile:1.7
#
# Albiz Media production image. One image, three jobs (docker-compose.yml):
#   app       Next.js standalone server (default command)
#   migrate   `prisma migrate deploy`, run once per deploy
#   realtime  the WebSocket server in realtime/
#
# Debian (glibc), not Alpine: the sharp and ffmpeg-static binaries are glibc.

ARG NODE_VERSION=22
ARG PNPM_VERSION=11.9.0

# ── base ─────────────────────────────────────────────────────────────────────
FROM node:${NODE_VERSION}-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
# openssl: Prisma's schema engine. tini: forwards signals, reaps ffmpeg.
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates tini \
 && rm -rf /var/lib/apt/lists/*

# ── deps ─────────────────────────────────────────────────────────────────────
FROM base AS deps
ARG PNPM_VERSION
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@${PNPM_VERSION} --activate
# postinstall runs patch-package and `prisma generate`, so both inputs are here.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc prisma.config.ts ./
COPY patches ./patches
COPY prisma ./prisma
RUN --mount=type=cache,id=albiz-pnpm-store,target=/pnpm-store \
    pnpm install --frozen-lockfile --store-dir /pnpm-store

# ── tools: what runs beside the Next.js server ───────────────────────────────
# Installed on their own so the traced app modules stay untouched. Versions are
# read from what the lockfile installed, so they cannot drift.
FROM deps AS tools
RUN set -eu; \
    version() { node -p "require('/app/node_modules/$1/package.json').version"; }; \
    mkdir -p /opt/prisma-cli /opt/realtime; \
    cd /opt/prisma-cli && npm init -y >/dev/null; \
    npm install --omit=dev --no-audit --no-fund "prisma@$(version prisma)" "dotenv@$(version dotenv)"; \
    cd /opt/realtime && npm init -y >/dev/null; \
    npm install --omit=dev --no-audit --no-fund "ws@$(version ws)" "dotenv@$(version dotenv)"; \
    npm cache clean --force

# ── build ────────────────────────────────────────────────────────────────────
FROM deps AS build
# Public values that `next build` writes into the browser and server bundles.
# Changing one needs a new image.
ARG NEXT_PUBLIC_ALLOWED_DOMAINS
ARG NEXT_PUBLIC_APPLE_BUNDLE_ID
ARG NEXT_PUBLIC_FIREBASE_API_KEY
ARG NEXT_PUBLIC_FIREBASE_APP_ID
ARG NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
ARG NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID
ARG NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
ARG NEXT_PUBLIC_FIREBASE_PROJECT_ID
ARG NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
ARG NEXT_PUBLIC_FIREBASE_VAPID_KEY
ARG NEXT_PUBLIC_REALTIME_ENABLED
ARG NEXT_PUBLIC_SOCKET_URL
ARG BUILD_MEMORY_MB=4096

COPY . .

# An empty value is not the same as unset: the code's fallbacks (`??`) would
# keep "", so empty ones are removed first.
# Not `pnpm build`: its prebuild step runs migrations against a live database.
RUN set -eu; \
    for name in $(env | sed -n 's/^\(NEXT_PUBLIC_[A-Z0-9_]*\)=$/\1/p'); do unset "$name"; done; \
    ./node_modules/.bin/prisma generate; \
    DOCKER_BUILD=1 NODE_ENV=production NODE_OPTIONS=--max-old-space-size=${BUILD_MEMORY_MB} \
      ./node_modules/.bin/next build --webpack

# Next's file tracing leaves the ffmpeg program itself out of the standalone
# tree (video thumbnails need it). Copied here, and run once so that a build
# without a working ffmpeg fails instead of shipping.
RUN set -eu; \
    cp node_modules/ffmpeg-static/ffmpeg .next/standalone/node_modules/ffmpeg-static/ffmpeg; \
    .next/standalone/node_modules/ffmpeg-static/ffmpeg -version >/dev/null

# ── runtime ──────────────────────────────────────────────────────────────────
FROM base AS runtime

# Prisma CLI for the one-shot migrate service.
WORKDIR /opt/prisma-cli
COPY --from=tools /opt/prisma-cli ./
COPY prisma.config.ts ./
COPY prisma/schema.prisma ./prisma/schema.prisma
COPY prisma/migrations ./prisma/migrations

WORKDIR /opt/realtime
COPY --from=tools /opt/realtime ./
COPY realtime/server.js realtime/verify-token.js realtime/logger.js ./

WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    # server.js binds $HOSTNAME, which Docker sets to the container id.
    HOSTNAME=0.0.0.0

COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build /app/public ./public
# public/ stays root-owned on purpose: uploads go to Azure. If Azure fails, the
# fallback that writes into public/ fails too (as it does on Vercel) instead of
# losing files at the next deploy. (The standalone tree already holds a copy
# owned by `node`, hence the chown.)
RUN mkdir -p .next/cache && chown node:node .next/cache && chown -R root:root public

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "server.js"]
