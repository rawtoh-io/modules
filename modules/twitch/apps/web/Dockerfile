# Build context: repository root.
FROM oven/bun:1-alpine AS manifests
WORKDIR /app
COPY . .
RUN find . -type f ! -name package.json ! -name bun.lock -delete

FROM oven/bun:1 AS build
WORKDIR /app
COPY --from=manifests /app ./
RUN bun install --frozen-lockfile --filter @rawtoh/twitch-web
COPY packages/ui/ packages/ui/
COPY modules/twitch/packages/shared/ modules/twitch/packages/shared/
COPY modules/twitch/apps/web/ modules/twitch/apps/web/
RUN bun run --filter @rawtoh/twitch-web build

# ── Static files ────────────────────────────────────────────────
# Self-contained image: nginx serves the SPA directly (k8s Deployment
# behind an Ingress, or reverse-proxied by Caddy in standalone mode).
FROM nginx:alpine AS production
COPY modules/twitch/apps/web/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/modules/twitch/apps/web/dist/ /usr/share/nginx/html/
