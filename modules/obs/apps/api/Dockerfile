# Build context: repository root.
FROM oven/bun:1-alpine AS manifests
WORKDIR /app
COPY . .
RUN find . -type f ! -name package.json ! -name bun.lock -delete

FROM oven/bun:1-alpine
WORKDIR /app
COPY --from=manifests /app ./
RUN bun install --frozen-lockfile --filter @rawtoh/obs-api

COPY packages/sdk-ts/ packages/sdk-ts/
COPY modules/obs/packages/shared/ modules/obs/packages/shared/
COPY modules/obs/apps/api/src/ modules/obs/apps/api/src/
COPY modules/obs/apps/api/tsconfig.json modules/obs/apps/api/
COPY modules/obs/apps/api/drizzle/ modules/obs/apps/api/drizzle/
COPY modules/obs/apps/api/migrate.ts modules/obs/apps/api/
COPY modules/obs/apps/api/drizzle.config.ts modules/obs/apps/api/

WORKDIR /app/modules/obs/apps/api

CMD ["sh", "-c", "bun run migrate.ts && bun run src/index.ts"]
