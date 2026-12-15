# Build context: repository root.
FROM oven/bun:1-alpine AS manifests
WORKDIR /app
COPY . .
RUN find . -type f ! -name package.json ! -name bun.lock -delete

FROM oven/bun:1 AS build
WORKDIR /app
COPY --from=manifests /app ./
RUN bun install --frozen-lockfile --filter @rawtoh/discord-web
COPY packages/ui/ packages/ui/
COPY modules/discord/packages/shared/ modules/discord/packages/shared/
COPY modules/discord/apps/web/ modules/discord/apps/web/
RUN bun run --filter @rawtoh/discord-web build

# ── Static files ────────────────────────────────────────────────
# Self-contained image: nginx serves the SPA directly (k8s Deployment
# behind an Ingress, or reverse-proxied by Caddy in standalone mode).
FROM nginx:alpine AS production
COPY modules/discord/apps/web/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/modules/discord/apps/web/dist/ /usr/share/nginx/html/
