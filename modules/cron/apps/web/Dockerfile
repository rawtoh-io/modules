# Build context: repository root.
FROM oven/bun:1-alpine AS manifests
WORKDIR /app
COPY . .
RUN find . -type f ! -name package.json ! -name bun.lock -delete

FROM oven/bun:1 AS build
WORKDIR /app
COPY --from=manifests /app ./
RUN bun install --frozen-lockfile --filter @rawtoh/cron-web
COPY packages/ui/ packages/ui/
COPY modules/cron/packages/shared/ modules/cron/packages/shared/
COPY modules/cron/apps/web/ modules/cron/apps/web/
RUN bun run --filter @rawtoh/cron-web build

# ── Static files ────────────────────────────────────────────────
# Self-contained image: nginx serves the SPA directly (k8s Deployment
# behind an Ingress, or reverse-proxied by Caddy in standalone mode).
FROM nginx:alpine AS production
COPY modules/cron/apps/web/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/modules/cron/apps/web/dist/ /usr/share/nginx/html/
