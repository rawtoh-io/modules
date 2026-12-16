# Module Board

Multi-tenant interactive board builder with drag & drop grid elements, real-time sync (SSE + WebSocket JSON-RPC 2.0) and hub auth; media lives in the hub's library.

## Stack

| Layer | Choice |
|-------|--------|
| API runtime | Bun |
| API framework | Hono |
| Database | PostgreSQL + Drizzle ORM |
| Frontend | React 19 + Vite 7 |
| Routing | TanStack Router (file-based) |
| Server state | TanStack React Query |
| Browser real-time | SSE (EventSource) |
| External real-time | WebSocket JSON-RPC 2.0 |
| Auth | `@rawtoh/module-sdk` (`/hono`): cookie SSO by default (hub session cookie forwarded to `GET /api/me`, no OAuth client); OIDC (openid-client) when `RAWTOH_CLIENT_ID` is set. Hono sessions (server-side storage in `session` table) carry OIDC tokens / OAuth state |
| Self-service install | User hub credentials (forwarded cookie, or OIDC token with scope `module:install`) → module provisions its Rawtoh instance itself (`POST /api/orgs/:orgId/install`) |
| Media | The hub's per-organization media library, called from the browser with the shared session cookie |
| Monorepo | Turbo + Bun workspaces |
| Linter / Formatter | Biome |
| UI | Base UI + Radix + Tailwind + shadcn |

## Structure

```
modules/board/
├── apps/
│   ├── api/                     # Hono backend (Bun runtime)
│   │   └── src/
│   │       ├── index.ts         # Hono app, middleware, route mounting
│   │       ├── session-storage.ts # @hono/session PostgreSQL storage (cookie carries sid only)
│   │       ├── db/
│   │       │   ├── schema.ts    # Drizzle table definitions (pgTable)
│   │       │   └── index.ts     # CRUD query functions
│   │       ├── middleware/
│   │       │   └── auth.ts      # SessionData/AuthEnv + requireAuth/resolveOrg bound from @rawtoh/module-sdk
│   │       ├── routes/
│   │       │   ├── auth.ts      # authRoutes() from the SDK (login, callback, me, logout)
│   │       │   ├── boards.ts    # Board CRUD + SSE stream
│   │       │   ├── elements.ts  # Element CRUD + broadcast
│   │       │   └── config.ts    # Enrôlement Ed25519, self-service install, gestion de la connexion WS
│   │       ├── sse.ts           # subscribe/broadcast (in-memory listeners)
│   │       └── connections.ts   # WS client pool, RPC method registry
│   │
│   └── web/                     # React 19 + Vite frontend
│       └── src/
│           ├── main.tsx         # Render, QueryClient, AuthProvider, Router
│           ├── router.tsx       # TanStack Router setup
│           ├── api/client.ts    # Ky HTTP client (board-api); api/hub.ts: hub origins from VITE_RAWTOH_*
│           ├── hooks/           # use-auth, use-sse, use-boards, use-elements, use-media
│           ├── components/      # BoardView, board-form, element-form, asset-picker
│           ├── components/ui/   # UI primitives (shadcn/Base UI/Radix + Tailwind)
│           └── routes/          # File-based routing (TanStack)
│               ├── signin.tsx            # Public sign-in page (?redirect= preserved through OIDC)
│               ├── o/$orgSlug/board/$boardId/  # Public board view
│               └── admin/o/$orgSlug/           # Admin panel

Protected routes wrap their content in `<RequireAuth>` (components/require-auth.tsx), which redirects to `/signin?redirect=<href>`; the SDK's `authRoutes` carries `returnTo` through either sign-in mode and resolves it against `APP_URL`.
│
└── packages/
    └── shared/                  # Zod schemas + inferred types, shared across API/Web
        └── src/
            ├── board.ts         # boardSchema, boardInsertSchema, Board, BoardInsert
            ├── element.ts       # elementSchema, elementInsertSchema, Element, ElementInsert
            ├── tmp-element.ts   # tmpElementSchema, TmpElement
            ├── tmp-board.ts     # tmpBoardSchema, TmpBoard
            ├── media.ts         # mediaSchema, Media (shape of the hub's media rows)
            ├── config.ts        # configSchema, Config
            └── user.ts          # userInfoSchema, orgSchema, UserInfo, Org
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
| Files | kebab-case | `element-form.tsx`, `use-auth.tsx` |
| Variables, functions | camelCase | `orgId`, `listBoards`, `setTmpField` |
| Types, components | PascalCase | `Board`, `ElementForm`, `WsClient` |
| Hooks | `use` + camelCase | `useAuth`, `useGetBoards`, `useSSE` |
| Zod schemas | camelCase + `Schema` | `boardSchema`, `elementInsertSchema` |
| SQL tables | snake_case | `board`, `tmp_element` |
| SQL columns | snake_case | `org_id`, `created_at`, `column_start` |
| API routes | kebab-case | `/api/orgs/:orgId/boards/:boardId` |
| Env vars | SCREAMING_SNAKE_CASE | `DATABASE_URL`, `SESSION_SECRET` |

### TypeScript

- `strict: true` everywhere
- `noUnusedLocals`, `noUnusedParameters` (web)
- `const` by default, `let` only when reassignment is needed
- `type` keyword for type-only imports
- Early returns for guards/validation
- Nullish coalescing (`??`) and optional chaining (`?.`)

## Patterns

### Shared: one file per entity

Each file exports Zod schema(s) + inferred types:

```typescript
// packages/shared/src/board.ts
import { z } from "zod"

export const boardSchema = z.object({ ... });
export const boardInsertSchema = boardSchema.extend({ ... });

export type Board = z.infer<typeof boardSchema>;
export type BoardInsert = z.infer<typeof boardInsertSchema>;
```

Import: `import type { Board } from "@module-board/shared/board"`

### API routes (Hono)

Each route file exports a Hono instance mounted in `index.ts`:

```typescript
const boards = new Hono<AuthEnv>();
boards.get("/api/orgs/:orgId/boards", requireAuth, resolveOrg(), async (c) => { ... });
boards.post("/api/orgs/:orgId/boards", requireAuth, resolveOrg("owner"), async (c) => { ... });
export default boards;
```

- `resolveOrg()`: member access
- `resolveOrg("owner")`: owner-only access
- Validation via Zod `safeParse()`
- SSE broadcast after mutations: `broadcast(orgId, boardId, "layout.changed", { boardId })`

### Database (Drizzle)

```typescript
// Schema: apps/api/src/db/schema.ts
export const board = pgTable("board", { ... }, (t) => [
  uniqueIndex("board_org_slug_uidx").on(t.orgId, t.slug),
]);

// Queries: apps/api/src/db/index.ts
export async function listBoards(orgId: string): Promise<Board[]> {
  return db.select().from(board).where(eq(board.orgId, orgId));
}
```

Migrations auto-generated by `drizzle-kit generate` in `/drizzle/`.

### Frontend hooks (React Query)

All `useQuery`, `useMutation` and `useQueryClient` calls must live in `hooks/` files. Components and routes never import directly from `@tanstack/react-query` (except `main.tsx` for the `QueryClientProvider`).

```typescript
// hooks/use-boards.ts
export function useGetBoards() {
  const org = useOrg();
  return useQuery({
    queryKey: ["boards", org.id],
    queryFn: () => query.get(`api/orgs/${org.id}/boards`).json<Board[]>(),
  });
}

// routes/admin/o/$orgSlug/boards/index.tsx
const { data: boards = [] } = useGetBoards(); // no direct useQuery here
```

### Forms (React Hook Form + Zod)

Form schemas are local to web components (not in shared):

```typescript
// apps/web/src/components/board-form.tsx
const boardFormSchema = z.object({ ... });
type BoardFormValues = z.infer<typeof boardFormSchema>;

const { control, handleSubmit } = useForm<BoardFormValues>({
  resolver: zodResolver(boardFormSchema),
});
```

### Real-time

- **SSE** (browser): `useSSE(orgId, boardId, handlers)` listens to `layout.changed`, `board.updated`, `tmp.updated`
- **WebSocket** (external system): JSON-RPC 2.0, methods registered in `connections.ts` (`element.update_text`, etc.), auto-reconnect with exponential backoff; hub close codes 4000 (disconnect requested) / 4001 (secret rotated) stop reconnection, with the reason tracked by `getDisconnectReason()` and exposed on `GET /connection/status`

### Media

The module stores no files. The hub origin is baked into the bundle (`VITE_RAWTOH_API_URL`, Docker build arg in CI); `hooks/use-media.ts` calls `<hub>/api/o/:orgId/media` straight from the browser with `credentials: "include"` (list, multipart upload tagged `board`, delete — hub owners only). Boards and elements keep the returned public `url`. OIDC mode has no media: the hub refuses bearer tokens on those routes.

## Commands

```bash
bun install          # Install the whole workspace (from anywhere in the repo)
bun run dev          # Start API + Web in dev mode
bun run build        # Production build
bun run typecheck    # TypeScript check
bun run test         # API tests
bun run lint         # Biome lint
bun run format       # Biome format
bun run db:generate  # Generate Drizzle migrations
bun run db:migrate   # Run migrations
bun run db:studio    # Drizzle Studio UI
```

## Local dev

Docker Compose provides PostgreSQL:

```bash
docker compose -f docker-compose.dev.yml up -d
```

Environment variables in `.env` at the root (see `.env.example`).

## Deployment

Step-by-step setup: **[DEPLOYMENT.md](DEPLOYMENT.md)** (DNS, GitHub secrets/variables, cluster secrets, first deploy).

The SPA is a self-contained `nginx:alpine` image (build copied in, SPA fallback + CSP in `apps/web/nginx/`), reverse-proxied with the API by the layer in front. Images are built by GitHub Actions → `ghcr.io/rawtoh-io/module-board-<api|web>:production` (+ `:production-<sha7>`).

**CI:** this module lives in the `rawtoh-io/modules` workspace; its images are built from the shared `docker/api.Dockerfile` and `docker/web.Dockerfile` and deployed by the root `.github/workflows/ci.yml`. `@rawtoh/module-sdk` and `@rawtoh/module-ui` come from the workspace (`packages/sdk-ts`, `packages/ui`). It talks to the hub through the public protocol only.

**Production (rawtoh.io): k3s** — kustomize overlay in `deploy/k8s/` (shared manifests: `deploy/k8s/module/` at the repository root), deployed into the shared `rawtoh` namespace of the main cluster. CI applies them on push to `main` (`kubectl kustomize deploy/k8s | envsubst '$DOMAIN' | kubectl apply -f -` + rollout restart of changed deployments; secrets: `KUBE_CONFIG`, variable: `DOMAIN`). TLS via the cluster's `letsencrypt-prod` ClusterIssuer, security headers via the shared `rawtoh-security-headers@kubernetescrd` Traefik middleware (CSP is set by the web nginx). Secrets (`board-secrets`) are created once manually from `deploy/k8s/bootstrap/secrets.example.yaml`. The module reaches the platform in-cluster: `ws://rpc:10006` (WS hub), database `board` on the platform's `postgres` pod (created once, see DEPLOYMENT.md).
