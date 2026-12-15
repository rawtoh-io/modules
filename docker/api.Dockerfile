# API image of a deployed module (modules/<MODULE>/apps/api).
# Build context: repository root.
#   docker build -f docker/api.Dockerfile --build-arg MODULE=twitch .
ARG MODULE

FROM oven/bun:1-alpine AS manifests
WORKDIR /app
COPY . .
RUN find . -type f ! -name package.json ! -name bun.lock -delete

FROM oven/bun:1-alpine
ARG MODULE
RUN test -n "$MODULE" || (echo "--build-arg MODULE=<name> is required" >&2; exit 1)
WORKDIR /app
COPY --from=manifests /app ./
RUN bun install --frozen-lockfile --filter "@rawtoh/${MODULE}-api"

COPY packages/sdk-ts/ packages/sdk-ts/
COPY modules/${MODULE}/packages/shared/ modules/${MODULE}/packages/shared/
COPY modules/${MODULE}/apps/api/src/ modules/${MODULE}/apps/api/src/
COPY modules/${MODULE}/apps/api/tsconfig.json modules/${MODULE}/apps/api/
COPY modules/${MODULE}/apps/api/drizzle/ modules/${MODULE}/apps/api/drizzle/
COPY modules/${MODULE}/apps/api/migrate.ts modules/${MODULE}/apps/api/
COPY modules/${MODULE}/apps/api/drizzle.config.ts modules/${MODULE}/apps/api/

WORKDIR /app/modules/${MODULE}/apps/api

CMD ["sh", "-c", "bun run migrate.ts && bun run src/index.ts"]
