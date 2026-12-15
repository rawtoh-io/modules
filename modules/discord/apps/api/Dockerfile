# Build context: repository root.
FROM oven/bun:1-alpine AS manifests
WORKDIR /app
COPY . .
RUN find . -type f ! -name package.json ! -name bun.lock -delete

FROM oven/bun:1-alpine
WORKDIR /app
COPY --from=manifests /app ./
RUN bun install --frozen-lockfile --filter @rawtoh/discord-api

COPY packages/sdk-ts/ packages/sdk-ts/
COPY modules/discord/packages/shared/ modules/discord/packages/shared/
COPY modules/discord/apps/api/src/ modules/discord/apps/api/src/
COPY modules/discord/apps/api/tsconfig.json modules/discord/apps/api/
COPY modules/discord/apps/api/drizzle/ modules/discord/apps/api/drizzle/
COPY modules/discord/apps/api/migrate.ts modules/discord/apps/api/
COPY modules/discord/apps/api/drizzle.config.ts modules/discord/apps/api/

WORKDIR /app/modules/discord/apps/api

CMD ["sh", "-c", "bun run migrate.ts && bun run src/index.ts"]
