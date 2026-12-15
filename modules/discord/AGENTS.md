# Module Discord

Multi-tenant Discord integration module. One global Rawtoh Discord application (bot); org owners add the bot to their servers, each server becomes one Rawtoh instance. JSON-RPC 2.0 methods for messages/reactions/roles/DMs, gateway events (messages, reactions, member join/leave), and WebSocket connection management.

## Stack

| Layer | Choice |
|-------|--------|
| API runtime | Bun |
| API framework | Hono |
| Database | PostgreSQL + Drizzle ORM |
| Frontend | React 19 + Vite 7 |
| Routing | TanStack Router (file-based) |
| Server state | TanStack React Query |
| Discord API | `@discordjs/rest` (REST, rate limits) + `@discordjs/ws` (gateway), one bot token for every server (`discord.ts`) |
| External real-time | WebSocket JSON-RPC 2.0 |
| Auth | `@rawtoh/module-sdk` (`/hono`): cookie SSO by default (hub session cookie forwarded to `GET /api/me`, no OAuth client); OIDC (openid-client) when `RAWTOH_CLIENT_ID` is set. Hono sessions (server-side storage in `session` table) carry OIDC tokens / OAuth state |
| Self-service install | User hub credentials (forwarded cookie, or OIDC token with scope `module:install`) → module provisions one Rawtoh instance per Discord server (`POST /api/orgs/:orgId/accounts/:accountId/install`) |
| Module ↔ hub auth | Ed25519 key pair per Discord server, generated locally at enrollment; `session.challenge` nonce signed and returned in `session.register` |
| Monorepo | Turbo + Bun workspaces |
| Linter / Formatter | Biome |
| UI | Radix + Tailwind + shadcn |

## Structure

```
module-discord/
├── apps/
│   ├── api/                     # Hono backend (Bun runtime)
│   │   └── src/
│   │       ├── index.ts         # Hono app, middleware, route mounting
│   │       ├── discord.ts       # REST client, gateway (dispatch → x-events payloads), bot install code exchange
│   │       ├── secret-crypto.ts # AES-GCM at rest for private keys
│   │       ├── rpc.ts           # JSON-RPC 2.0 method registration
│   │       ├── connections.ts   # One HubConnection per server, gateway events routed by guild
│   │       ├── session-storage.ts # @hono/session PostgreSQL storage (cookie carries sid only)
│   │       ├── db/
│   │       │   └── index.ts     # CRUD query functions
│   │       ├── middleware/
│   │       │   └── auth.ts      # SessionData/AuthEnv + requireAuth/resolveOrg bound from @rawtoh/module-sdk
│   │       ├── routes/
│   │       │   ├── auth.ts      # authRoutes() from the SDK + "add bot to server" connect/callback
│   │       │   └── accounts.ts  # Server CRUD (removal makes the bot leave), self-service install, credentials, connection
│   │
│   └── web/                     # React 19 + Vite frontend
│       └── src/
│           ├── main.tsx         # Render, QueryClient, AuthProvider, Router
│           ├── api/client.ts    # Ky HTTP client
│           ├── hooks/           # use-auth, use-accounts
│           ├── components/      # Login, theme-provider
│           ├── components/ui/   # UI primitives (shadcn/Radix + Tailwind)
│           └── routes/          # File-based routing (TanStack)
│               ├── index.tsx                    # Organizations list
│               └── o/$orgSlug/index.tsx         # Server management
│
├── packages/
│   └── shared/                  # Zod schemas shared across API/Web
│       └── src/
│           └── validation.ts
│
├── Caddyfile                  # Standalone entry point (imports caddy/module-discord.caddy)
├── caddy/module-discord.caddy  # Caddy site block (SPA reverse-proxied to the nginx container)
├── deploy/k8s/                # k3s manifests (kustomize, $DOMAIN templated via envsubst)
├── docker-compose.yml         # Production stack (base)
├── docker-compose.caddy.yml   # Standalone override (adds Caddy, TLS)
├── docker-compose.proxy.yml   # External reverse proxy override (PROXY_NETWORK)
└── (CI: .github/workflows/ci.yml at the repository root — build images → GHCR, deploy to k3s)
```

## Code standards

### Style (Biome)

- **Indentation**: tabs
- **Quotes**: double quotes (`"`)
- **Semicolons**: yes
- **Imports**: auto-organized by Biome

### Naming

| Element | Convention | Example |
|---------|-----------|---------|
| Files | kebab-case | `use-auth.tsx`, `use-accounts.ts` |
| Variables, functions | camelCase | `orgId`, `listConfigs`, `reconnectAccount` |
| Types, components | PascalCase | `Account`, `HubConnection`, `WsClient` |
| Hooks | `use` + camelCase | `useAuth`, `useAccounts`, `useInstallAccount` |
| SQL tables | snake_case | `account` |
| SQL columns | snake_case | `org_id`, `guild_id`, `instance_id` |
| API routes | kebab-case | `/api/orgs/:orgId/accounts/:accountId` |
| Env vars | SCREAMING_SNAKE_CASE | `DATABASE_URL`, `DISCORD_BOT_TOKEN` |

### TypeScript

- `strict: true` everywhere
- `const` by default, `let` only when reassignment is needed
- `type` keyword for type-only imports
- Early returns for guards/validation
- Nullish coalescing (`??`) and optional chaining (`?.`)

## Patterns

### Database (Drizzle)

```typescript
// Schema: apps/api/src/db/schema.ts
export const account = pgTable("account", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  instanceId: text("instance_id"),   // Rawtoh module instance + its
  privateKey: text("private_key"),   // Ed25519 key (encrypted at rest)
  guildId: text("guild_id").notNull().unique(), // one org per server
  guildName: text("guild_name").notNull(),
  // ...
});

// Queries: apps/api/src/db/index.ts
export async function listAccounts(orgId: string): Promise<Account[]> {
  return db.select().from(account).where(eq(account.orgId, orgId));
}
```

Migrations auto-generated by `drizzle-kit generate` in `/drizzle/`.

### API routes (Hono)

Each route file exports a Hono instance mounted in `index.ts`:

```typescript
const accounts = new Hono<AuthEnv>();
accounts.get("/api/orgs/:orgId/accounts", requireAuth, resolveOrg("owner"), async (c) => { ... });
accounts.delete("/api/orgs/:orgId/accounts/:accountId", requireAuth, resolveOrg("owner"), async (c) => { ... });
export default accounts;
```

- `resolveOrg("owner")`: owner-only access (most account operations)
- Validation via Zod `safeParse()`

### JSON-RPC 2.0 (WebSocket)

Methods registered in `rpc.ts`, organized by domain:

```typescript
add<{ channel_id?: string; message_id?: string }>("message.delete", "Failed to delete message", async ({ channel_id, message_id }) => {
  await rest.delete(Routes.channelMessage(await channel(channel_id), required(message_id, "message_id")));
  return { ok: true };
});
```

**Server scoping (security):** the bot token reaches every server, so every channel/user ID from the hub goes through `channel()` / `member()` (checked against the instance's guild), or through a `Routes.guild*(guildId, …)` path. Never call a channel route with a raw ID.

Keep `manifest.json` (OpenRPC methods + `x-events`) in sync with `rpc.ts` and the gateway switch in `discord.ts`.

### Frontend hooks (React Query)

All `useQuery`, `useMutation` and `useQueryClient` calls must live in `hooks/` files. Components and routes never import directly from `@tanstack/react-query` (except `main.tsx` for the `QueryClientProvider`).

```typescript
// hooks/use-accounts.ts
export function useAccounts() {
  const org = useOrg();
  return useQuery({
    queryKey: ["accounts", org.id],
    queryFn: () => query.get(`api/orgs/${org.id}/accounts`).json<Config[]>(),
  });
}
```

### Real-time

- **WebSocket** (Rawtoh hub): JSON-RPC 2.0, methods registered in `rpc.ts`, auto-reconnect with exponential backoff (1s to 64s), ping every 10s
- **Discord gateway**: one session for the whole module (`startGateway`), intents Guilds, GuildMembers, GuildMessages, GuildMessageReactions, MessageContent (the two privileged ones must be enabled in the Developer Portal; approval required past 100 servers). Dispatches are routed by `guild_id` to that server's `HubConnection.emit`. **Keep 1 API replica**: a second one would open a second gateway session and deliver every event twice

### Connection management

`connections.ts` wraps `HubConnection` from `@rawtoh/module-sdk` (challenge/response registration, reconnect with backoff 1s → 64s, `event.subscribe` table, close codes 4000/4001 → no reconnect, reason surfaced in the UI over the SSE status stream). `event.subscribe` / `event.unsubscribe` are registered in `rpc.ts` against `hub.subscriptions`.

### Auth flow

1. **User login**: cookie SSO — the hub session cookie (`COOKIE_DOMAIN`) is forwarded to `GET /api/me` on every request (30 s cache); or Rawtoh OIDC (PKCE + RFC 8707 `resource`, scope `module:install`) when `RAWTOH_CLIENT_ID` is set → session cookie (sid only, data in `session` table)
2. **Add to server**: `GET /api/orgs/:orgId/discord/connect` → Discord authorize URL (`scope=bot`, `response_type=code`). The server admin picks a server; `/callback/discord` exchanges the code and takes the server from the token response (never from the `guild_id` query param) → one `account` row per server. A server already linked to another org is refused (`guild_taken`)
3. **No per-account Discord credentials**: `DISCORD_BOT_TOKEN` (env) acts on every server
4. **Self-service install**: `POST /api/orgs/:orgId/accounts/:accountId/install` uses the user's hub credentials (cookie or OIDC token) to provision one Rawtoh module instance per Discord server (name = server name) → the returned enrollment token is redeemed immediately, storing `instanceId`/`privateKey`/`rpcUrl` on the account row
5. **WebSocket register**: sign the hub's `session.challenge` nonce with the account's private key → `session.register` on Rawtoh hub → RPC methods available

## Commands

```bash
bun install          # Install dependencies
bun run dev          # Start API + Web in dev mode
bun run dev:api      # Start API only
bun run dev:web      # Start Web only
bun run build        # Production build
bun run typecheck    # TypeScript check
bun run lint         # Biome lint
bun run format       # Biome format
bun run db:generate  # Generate Drizzle migrations
bun run db:migrate   # Run migrations
bun run db:push      # Push schema to DB
bun run db:studio    # Drizzle Studio UI
```

## Local dev

Docker Compose provides PostgreSQL:

```bash
docker compose -f docker-compose.dev.yml up -d
```

Environment variables in `.env` at the root:

- `RAWTOH_ISSUER`, `RAWTOH_APP_URL` — Rawtoh hub; `RAWTOH_CLIENT_ID`, `RAWTOH_CLIENT_SECRET` only for OIDC
- `RAWTOH_SCOPES` — must include `module:install` for self-service install (`openid profile email module:install`)
- `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_BOT_TOKEN` — the global Rawtoh Discord app (required, the API refuses to start without them)
- `DISCORD_REDIRECT_URI` — must be registered as an OAuth2 redirect on that app
- `DATABASE_URL` — PostgreSQL connection string
- `SESSION_SECRET` — Session encryption (64+ chars)
- `RAWTOH_WS_URL` — WebSocket hub URL
- `RAWTOH_MODULE_SLUG` — optional, module definition slug (default `discord`); set it to install a local copy under another slug

## Deployment

Step-by-step setup: **[DEPLOYMENT.md](DEPLOYMENT.md)** (DNS, GitHub secrets/variables, cluster secrets, first deploy).

The SPA is a self-contained `nginx:alpine` image (build copied in, SPA fallback + CSP in `apps/web/nginx/`), reverse-proxied with the API by the layer in front. Images are built by GitHub Actions → `ghcr.io/rawtoh-io/module-discord-<api|web>:production` (+ `:production-<sha7>`; pin `IMAGE_TAG` to roll back).

**Production (rawtoh.io): k3s** — kustomize manifests in `deploy/k8s/`, deployed into the shared `rawtoh` namespace of the main cluster. CI applies them on push to `main` (`kubectl kustomize deploy/k8s | envsubst '$DOMAIN' | kubectl apply -f -` + rollout restart of changed deployments; secrets: `KUBE_CONFIG`, variable: `DOMAIN`). TLS via the cluster's `letsencrypt-prod` ClusterIssuer, security headers via the shared `rawtoh-security-headers@kubernetescrd` Traefik middleware (CSP is set by the web nginx). Secrets (`discord-secrets`) are created once manually from `deploy/k8s/bootstrap/secrets.example.yaml`. The module reaches the platform in-cluster: `ws://rpc:10006` (WS hub), database `discord` on the platform's `postgres` pod (created once, see DEPLOYMENT.md).

**Self-hosting (Docker Compose):**

- `docker-compose.yml` — base production stack: `discord-postgres`, `discord-api` (:11000), `discord-web` (nginx :80)
- `caddy/module-discord.caddy` — the Caddy site block (`discord.<DOMAIN>`): proxied paths, SPA proxying. Single source reused by both modes
- `Caddyfile` — standalone entry point: global options + `import /etc/caddy/module-discord.caddy`
- `docker-compose.caddy.yml` — standalone override: adds the `caddy` service (ports 80/443, env `DOMAIN` + `ACME_EMAIL`)
- `docker-compose.proxy.yml` — external-proxy override: joins an existing Docker network (`PROXY_NETWORK` in `.env`) so your own reverse proxy can reach `discord-api:11000` and `discord-web:80`. With Caddy in front: drop `caddy/module-discord.caddy` into a directory imported by your main Caddyfile, then `caddy reload`

```bash
# Standalone (own server)
docker compose -f docker-compose.yml -f docker-compose.caddy.yml up -d

# Behind your own reverse proxy
docker compose -f docker-compose.yml -f docker-compose.proxy.yml up -d
```

Required `.env` (compose production): `PUBLIC_DOMAIN`, `POSTGRES_PASSWORD`, `SESSION_SECRET`, `RAWTOH_ISSUER` (+ `RAWTOH_CLIENT_ID`/`RAWTOH_CLIENT_SECRET` for OIDC off the hub domain), `RAWTOH_WS_URL`, `ENCRYPTION_KEY`, `DISCORD_CLIENT_ID`/`DISCORD_CLIENT_SECRET`/`DISCORD_BOT_TOKEN` (+ `ACME_EMAIL` standalone, `PROXY_NETWORK` external-proxy).

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->
