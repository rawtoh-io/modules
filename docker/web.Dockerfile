# Web (SPA) image of a deployed module (modules/<MODULE>/apps/web).
# Build context: repository root.
#   docker build -f docker/web.Dockerfile --build-arg MODULE=twitch .
ARG MODULE

FROM oven/bun:1-alpine AS manifests
WORKDIR /app
COPY . .
RUN find . -type f ! -name package.json ! -name bun.lock -delete

FROM oven/bun:1 AS build
ARG MODULE
RUN test -n "$MODULE" || (echo "--build-arg MODULE=<name> is required" >&2; exit 1)
WORKDIR /app
COPY --from=manifests /app ./
RUN bun install --frozen-lockfile --filter "@rawtoh/${MODULE}-web"
COPY packages/ui/ packages/ui/
COPY modules/${MODULE}/packages/shared/ modules/${MODULE}/packages/shared/
COPY modules/${MODULE}/apps/web/ modules/${MODULE}/apps/web/
# Hub origins baked into the bundle by the modules that call the hub from the
# browser (board's media library). CI passes https://app.<DOMAIN> for both;
# unset, those modules fall back to their dev defaults.
ARG VITE_RAWTOH_API_URL
ARG VITE_RAWTOH_APP_URL
RUN bun run --filter "@rawtoh/${MODULE}-web" build

# ── Static files ────────────────────────────────────────────────
# Self-contained image: nginx serves the SPA directly (k8s Deployment
# behind an Ingress, or reverse-proxied by Caddy in standalone mode).
# The nginx config stays per module (its CSP is app-specific).
FROM nginx:alpine AS production
ARG MODULE
COPY modules/${MODULE}/apps/web/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/modules/${MODULE}/apps/web/dist/ /usr/share/nginx/html/
