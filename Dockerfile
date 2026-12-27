# syntax=docker/dockerfile:1.7
#
# LookAtMe-DS — production image (see specs/01-architecture.md#deploy).
# A single Node process: API, WebSocket, media and the client build (dashboard + player).
#
# Based on Debian (glibc): the native modules (better-sqlite3, sharp, @napi-rs/canvas,
# @node-rs/argon2) have prebuilt binaries for this platform.

ARG NODE_VERSION=24

# ── 1. Build: full dependencies, client (Vite) and server (tsup) ─────────────
FROM node:${NODE_VERSION}-bookworm-slim AS build
WORKDIR /app

# Build tools, in case a native module has no prebuilt binary.
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

# Manifests first: the dependency layer stays cached until they change.
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

COPY tsconfig.base.json ./
COPY shared shared
COPY server server
COPY client client
RUN npm run build

# ── 2. Production dependencies of the server only ────────────────────────────
FROM node:${NODE_VERSION}-bookworm-slim AS deps
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN --mount=type=cache,target=/root/.npm \
  npm ci --omit=dev --workspace=server --include-workspace-root=false --no-audit --no-fund

# ── 3. Runtime ────────────────────────────────────────────────────────────────
FROM node:${NODE_VERSION}-bookworm-slim AS runtime

# ffmpeg/ffprobe are optional: they provide video duration and thumbnails.
# For a lighter image: docker compose build --build-arg WITH_FFMPEG=false
ARG WITH_FFMPEG=true
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates fonts-dejavu-core \
  && if [ "$WITH_FFMPEG" = "true" ]; then apt-get install -y --no-install-recommends ffmpeg; fi \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATA_DIR=/data

WORKDIR /app
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=deps --chown=node:node /app/package.json ./package.json
COPY --chown=node:node shared/package.json shared/
COPY --from=build --chown=node:node /app/server/package.json server/
COPY --from=build --chown=node:node /app/server/dist server/dist
COPY --from=build --chown=node:node /app/server/drizzle server/drizzle
COPY --from=build --chown=node:node /app/client/dist client/dist

# Database, media, thumbnails and imports: all in a single volume.
RUN mkdir -p /data && chown node:node /data
VOLUME ["/data"]

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"

WORKDIR /app/server
CMD ["node", "dist/index.js"]
