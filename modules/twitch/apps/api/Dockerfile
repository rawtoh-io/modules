# Build context: repository root.
FROM oven/bun:1-alpine AS manifests
WORKDIR /app
COPY . .
RUN find . -type f ! -name package.json ! -name bun.lock -delete

FROM oven/bun:1-alpine
WORKDIR /app
COPY --from=manifests /app ./
RUN bun install --frozen-lockfile --filter @rawtoh/twitch-api

COPY packages/sdk-ts/ packages/sdk-ts/
COPY modules/twitch/packages/shared/ modules/twitch/packages/shared/
COPY modules/twitch/apps/api/src/ modules/twitch/apps/api/src/
COPY modules/twitch/apps/api/tsconfig.json modules/twitch/apps/api/
COPY modules/twitch/apps/api/drizzle/ modules/twitch/apps/api/drizzle/
COPY modules/twitch/apps/api/migrate.ts modules/twitch/apps/api/
COPY modules/twitch/apps/api/drizzle.config.ts modules/twitch/apps/api/

WORKDIR /app/modules/twitch/apps/api

CMD ["sh", "-c", "bun run migrate.ts && bun run src/index.ts"]
