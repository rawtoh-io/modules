# Module Cron

Multi-tenant cron module. Each org has **one** cron config (`account` row,
`org_id` unique = one Rawtoh hub instance) holding 0..N crons in the `cron`
table (`name`, `schedule`, `timezone`; `unique(account_id, name)`, cascade on
account delete). Only the org owner can manage them (`resolveOrg("owner")`).
Every time a cron fires, the instance emits `cron.tick` over the hub RPC
(`event.subscription`) with `{ name, schedule, timezone, timestamp }`, so
several crons on the same schedule are split in the trigger condition:

```ts
// Two crons "0 0 * * *" (Europe/Paris): "twitch" and "obs"
event.payload.name === "twitch"
```

Scheduling is in-process with [croner](https://github.com/hexagon/croner)
(timezone-aware, unlike `Bun.cron.parse` which is UTC-only). Jobs tick whether
or not the hub is connected; a tick with no hub subscriber is dropped (no
catch-up).

## Stack

| Layer | Choice |
|-------|--------|
| API runtime | Bun |
| API framework | Hono |
| Scheduler | croner (in-process, IANA timezones) |
| Database | PostgreSQL + Drizzle ORM |
| Frontend | React 19 + Vite 7 |
| Routing | TanStack Router (file-based) |
| Server state | TanStack React Query |
| External real-time | WebSocket JSON-RPC 2.0 (hub), SSE (status) |
| Auth | `@rawtoh/module-sdk` (`/hono`): cookie SSO by default; OIDC when `RAWTOH_CLIENT_ID` is set |
| Self-service install | User hub credentials → one Rawtoh instance per org (`POST /api/orgs/:orgId/accounts/:accountId/install`) |
| Module ↔ hub auth | Ed25519 key pair per instance, generated locally at enrollment; `session.challenge` nonce signed and returned in `session.register` |
| Monorepo | Turbo + Bun workspaces |
| UI | Radix + Tailwind + shadcn |

## Structure

```
module-cron/
├── apps/
│   ├── api/src/
│   │   ├── index.ts           # Hono app, middleware, routes, starts connections + jobs
│   │   ├── scheduler.ts       # one croner job per cron row (scheduleCron / unscheduleCron)
│   │   ├── connections.ts     # Hub WS connections per account, emitEvent()
│   │   ├── rpc.ts             # cron.list + event.subscribe / unsubscribe
│   │   ├── db/                # schema (account, session) + queries
│   │   └── routes/            # auth, accounts (config, crons CRUD, install, enrollment, SSE)
│   └── web/src/routes/        # / (orgs), /o/$orgSlug (org cron config + per-cron editor)
├── packages/shared/src/
│   └── validation.ts          # Zod schemas (cron expression + timezone validated with croner, unique names)
└── manifest.json              # cron.list, event cron.tick
```

## Code standards

Same as the other modules: Biome (tabs, double quotes, semicolons), kebab-case
files, camelCase vars, PascalCase components, snake_case SQL, SCREAMING_SNAKE_CASE
env vars, `strict: true`, hooks-only React Query (components never import
`@tanstack/react-query` directly).

## Key patterns

### Hub connection management

Same pattern as module-twitch: first attempt in-band (HTTP routes
get immediate feedback), reconnect loop in background, exponential backoff
1s→64s, close codes 4000 (disconnect requested) / 4001 (secret rotated) stop
reconnection and set a `disconnectReason` surfaced in the UI over SSE.

### Status

SSE (`GET .../accounts/events`): `{ hub: { connected, reason } }` per account.

## Commands

```bash
bun install          # Install dependencies
bun run dev          # Start API (:10800) + Web (:10801) in dev mode
bun run dev:api      # Start API only
bun run dev:web      # Start Web only
bun run build        # Production build
bun run lint         # Biome lint
bun run db:generate  # Generate Drizzle migrations
bun run db:migrate   # Run migrations
```

## Local dev

```bash
docker compose -f docker-compose.dev.yml up -d   # PostgreSQL on :10802
cp .env.example .env                             # cookie SSO by default
bun run db:migrate
bun run dev
```

Requires a module definition with slug `cron` registered in Rawtoh (import
`manifest.json`). Users sign in through the hub's session cookie; an OAuth
client (redirect URI `<APP_URL>/callback`, scopes `openid profile email
module:install`) is only needed when self-hosting off the hub domain.

Env vars: see `.env.example`. Dev ports: API 10800, Web 10801, Postgres 10802.

## Deployment

Step-by-step setup: **[DEPLOYMENT.md](DEPLOYMENT.md)** (DNS, GitHub secrets/variables, cluster secrets, first deploy).

The SPA is a self-contained `nginx:alpine` image (build copied in, SPA fallback + CSP in `apps/web/nginx/`), reverse-proxied with the API by the layer in front. Images are built by GitHub Actions → `ghcr.io/rawtoh-io/module-cron-<api|web>:production` (+ `:production-<sha7>`).

**Production (rawtoh.io): k3s** — kustomize overlay in `deploy/k8s/` (shared manifests: `deploy/k8s/module/` at the repository root), deployed into the shared `rawtoh` namespace of the main cluster. CI applies them on push to `main` (`kubectl kustomize deploy/k8s | envsubst '$DOMAIN' | kubectl apply -f -` + rollout restart of changed deployments; secrets: `KUBE_CONFIG`, variable: `DOMAIN`). TLS via the cluster's `letsencrypt-prod` ClusterIssuer, security headers via the shared `rawtoh-security-headers@kubernetescrd` Traefik middleware (CSP is set by the web nginx). Secrets (`cron-secrets`) are created once manually from `deploy/k8s/bootstrap/secrets.example.yaml`. The module reaches the platform in-cluster: `ws://rpc:10006` (WS hub), database `cron` on the platform's `postgres` pod (created once, see DEPLOYMENT.md).

**Self-hosting (Docker Compose):**

- `docker-compose.yml` — base production stack: `cron-postgres`, `cron-api` (:10800), `cron-web` (nginx :80)
- `caddy/module-cron.caddy` — the Caddy site block (`cron.<DOMAIN>`): proxied paths, SPA proxying. Single source reused by both modes
- `Caddyfile` — standalone entry point: global options + `import /etc/caddy/module-cron.caddy`
- `docker-compose.caddy.yml` — standalone override: adds the `caddy` service (ports 80/443, env `DOMAIN` + `ACME_EMAIL`)
- `docker-compose.proxy.yml` — external-proxy override: joins an existing Docker network (`PROXY_NETWORK` in `.env`) so your own reverse proxy can reach `cron-api:10800` and `cron-web:80`. With Caddy in front: drop `caddy/module-cron.caddy` into a directory imported by your main Caddyfile, then `caddy reload`

```bash
# Standalone (own server)
docker compose -f docker-compose.yml -f docker-compose.caddy.yml up -d

# Behind your own reverse proxy
docker compose -f docker-compose.yml -f docker-compose.proxy.yml up -d
```

Required `.env` (compose production): `PUBLIC_DOMAIN`, `POSTGRES_PASSWORD`, `SESSION_SECRET`, `RAWTOH_ISSUER` (+ `RAWTOH_CLIENT_ID`/`RAWTOH_CLIENT_SECRET` for OIDC off the hub domain), `RAWTOH_WS_URL` (+ `ACME_EMAIL` standalone, `PROXY_NETWORK` external-proxy).

CSP note: the cron-web nginx CSP allows `connect-src 'self' ws: wss:` — the
browser agent must reach cron-websocket on the user's machine (localhost/LAN).

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->
