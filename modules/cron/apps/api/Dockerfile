# Build context: repository root.
FROM oven/bun:1-alpine AS manifests
WORKDIR /app
COPY . .
RUN find . -type f ! -name package.json ! -name bun.lock -delete

FROM oven/bun:1-alpine
WORKDIR /app
COPY --from=manifests /app ./
RUN bun install --frozen-lockfile --filter @rawtoh/cron-api

COPY packages/sdk-ts/ packages/sdk-ts/
COPY modules/cron/packages/shared/ modules/cron/packages/shared/
COPY modules/cron/apps/api/src/ modules/cron/apps/api/src/
COPY modules/cron/apps/api/tsconfig.json modules/cron/apps/api/
COPY modules/cron/apps/api/drizzle/ modules/cron/apps/api/drizzle/
COPY modules/cron/apps/api/migrate.ts modules/cron/apps/api/
COPY modules/cron/apps/api/drizzle.config.ts modules/cron/apps/api/

WORKDIR /app/modules/cron/apps/api

CMD ["sh", "-c", "bun run migrate.ts && bun run src/index.ts"]
