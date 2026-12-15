# module-x

Module Rawtoh pour l'integration X. Fournit une interface web (Hono) pour connecter des comptes X via OAuth, et expose l'API X via JSON-RPC 2.0 sur WebSocket.

## Stack

- **Runtime** : Bun
- **Framework web** : Hono
- **Base de donnees** : PostgreSQL (Drizzle ORM)
- **X** : API v2 en `fetch` direct (OAuth 2.0 + PKCE)
- **Communication** : JSON-RPC 2.0 sur WebSocket (json-rpc-2.0 + ws)

## Fonctionnalites

- Authentification par SSO cookie Rawtoh (sous-domaine du hub), ou OIDC en auto-hébergé
- Connexion de comptes X par organisation (OAuth X)
- Installation self-service : provisionnement automatique d'une instance Rawtoh par compte X (credentials OAuth2 `client_id`/`client_secret`)
- Connexion WebSocket au hub Rawtoh avec reconnexion automatique (signature Ed25519 d'un nonce)
- BYOK : chaque organisation saisit le Client ID / Secret de sa propre app X (secret chiffre au repos) ; quota et facturation X restent les siens
- API RPC exposant les actions X : posts, likes, reposts, DM

## Variables d'environnement

| Variable | Description | Defaut |
|---|---|---|
| `SESSION_SECRET` | Secret pour les sessions | requis |
| `DATABASE_URL` | URL de connexion PostgreSQL | `postgres://rawtoh:rawtoh@localhost:10902/x` |
| `RAWTOH_APP_URL` | URL du hub Rawtoh (page de connexion) | origine de `RAWTOH_ISSUER` |
| `RAWTOH_CLIENT_ID` | Client ID OAuth Rawtoh — uniquement en auto-hébergé hors du domaine du hub (active OIDC) | — |
| `RAWTOH_CLIENT_SECRET` | Client Secret OAuth Rawtoh (idem) | — |
| `RAWTOH_ISSUER` | URL de l'issuer Rawtoh | requis |
| `RAWTOH_REDIRECT_URI` | URI de callback OAuth Rawtoh (mode OIDC) | — |
| `RAWTOH_SCOPES` | Scopes OAuth Rawtoh | `openid profile email module:install` |
| `RAWTOH_WS_URL` | URL WebSocket du hub Rawtoh | `ws://127.0.0.1:10006` |
| `RAWTOH_MODULE_SLUG` | Slug de la definition de module dans Rawtoh (tester une copie locale sous un autre slug) | `x` |
| `X_REDIRECT_URI` | URI de callback OAuth X | `http://localhost:10900/callback/x` |
| `X_SCOPES` | Scopes OAuth X (espace-separes, garder `offline.access`) | liste par defaut dans le code |

## Developpement

```bash
cp .env.example .env
# Editer .env avec vos valeurs

bun install
bun run db:generate   # Generer les migrations
bun run db:migrate    # Appliquer les migrations
bun run dev           # Lancer en mode watch
```

## Deploiement Docker

Le front est une image nginx autonome (build statique Vite servi sur :80) ; l'API est reverse-proxifee.
Les images sont buildees par la CI GitHub et tirees depuis GHCR (ajouter `--build` pour builder localement).

```bash
# Serveur dedie (Caddy inclus, TLS automatique)
docker compose -f docker-compose.yml -f docker-compose.caddy.yml up -d

# Derriere votre propre reverse proxy (Caddy, Traefik, ...)
docker compose -f docker-compose.yml -f docker-compose.proxy.yml up -d
# -> definir PROXY_NETWORK dans .env, voir docker-compose.proxy.yml
# -> avec Caddy : copier caddy/module-x.caddy dans un dossier importe
#    par votre Caddyfile principal (import /etc/caddy/sites/*.caddy), puis reload
```

Variables requises dans `.env` : voir la section Production de `.env.example`.
Le Dockerfile execute automatiquement les migrations au demarrage (`bun run migrate.ts`).

## Deploiement k3s (production rawtoh.io)

Voir **[DEPLOYMENT.md](DEPLOYMENT.md)** pour les instructions completes (DNS, secrets, CI).

Le module se deploie dans le cluster k3s partage (namespace `rawtoh`) — manifests kustomize dans `deploy/k8s/` :

```bash
export DOMAIN=rawtoh.io
kubectl kustomize deploy/k8s | envsubst '$DOMAIN' | kubectl apply -f -
```

Secrets crees une fois manuellement (`deploy/k8s/bootstrap/secrets.example.yaml`). La CI deploie automatiquement sur push `main` (secret `KUBE_CONFIG`, variable `DOMAIN`). TLS via le ClusterIssuer `letsencrypt-prod` du cluster, headers de securite via le middleware Traefik partage `rawtoh-security-headers@kubernetescrd`.

## Methodes RPC

Le module expose les methodes suivantes via JSON-RPC 2.0 (detail dans `manifest.json`) :

- `user.me` / `user.get_by_username`
- `post.create` (texte, `reply_to`, `quote_id`) / `post.get` / `post.delete`
- `post.like` / `post.unlike` / `post.repost` / `post.unrepost`
- `dm.send` (par `user_id` ou `username`)

Pas d'evenements pour l'instant : le temps reel X (filtered stream, Account Activity) est reserve aux offres payantes hautes ; un trigger « nouvelle mention » se ferait en polling.

```bash
docker compose -f docker-compose.dev.yml up -d
```