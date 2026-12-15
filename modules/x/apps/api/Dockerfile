# Build context: repository root.
FROM oven/bun:1-alpine AS manifests
WORKDIR /app
COPY . .
RUN find . -type f ! -name package.json ! -name bun.lock -delete

FROM oven/bun:1-alpine
WORKDIR /app
COPY --from=manifests /app ./
RUN bun install --frozen-lockfile --filter @rawtoh/x-api

COPY packages/sdk-ts/ packages/sdk-ts/
COPY modules/x/packages/shared/ modules/x/packages/shared/
COPY modules/x/apps/api/src/ modules/x/apps/api/src/
COPY modules/x/apps/api/tsconfig.json modules/x/apps/api/
COPY modules/x/apps/api/drizzle/ modules/x/apps/api/drizzle/
COPY modules/x/apps/api/migrate.ts modules/x/apps/api/
COPY modules/x/apps/api/drizzle.config.ts modules/x/apps/api/

WORKDIR /app/modules/x/apps/api

CMD ["sh", "-c", "bun run migrate.ts && bun run src/index.ts"]
