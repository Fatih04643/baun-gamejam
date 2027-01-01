# syntax=docker/dockerfile:1
# Üretim imajı: Next.js (next start) + Prisma CLI (açılışta migrate deploy).
# glibc tabanlı imaj: sharp ve @node-rs/argon2 hazır ikili paketlerle kurulur.

FROM node:24-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
RUN npm ci --no-audit --no-fund

FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Derleme sırasında veritabanına bağlanılmaz; env doğrulaması için geçici değerler.
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" APP_URL="https://example.invalid" \
    sh -c "npx prisma generate && npx next build"

FROM node:24-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 STORAGE_DIR=/data/storage
RUN apt-get update && apt-get install -y --no-install-recommends wget fontconfig fonts-dejavu-core && rm -rf /var/lib/apt/lists/* \
  && groupadd -r app && useradd -r -g app -d /app app && mkdir -p /data/storage && chown -R app:app /data
COPY --from=build --chown=app:app /app/.next ./.next
COPY --from=build --chown=app:app /app/node_modules ./node_modules
COPY --from=build --chown=app:app /app/src/generated ./src/generated
COPY --from=build --chown=app:app /app/package.json /app/next.config.ts /app/prisma.config.ts ./
COPY --from=build --chown=app:app /app/prisma ./prisma
COPY --from=build --chown=app:app /app/src ./src
COPY --from=build --chown=app:app /app/assets ./assets
COPY --chown=app:app deploy/entrypoint.sh ./entrypoint.sh
USER app
EXPOSE 3000
# Kalıcı dosyalar /data/storage altındadır; birim docker-compose.prod.yml veya barındırma platformunda bağlanır.
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
ENTRYPOINT ["sh", "./entrypoint.sh"]
