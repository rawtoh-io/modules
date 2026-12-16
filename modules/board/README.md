# Board

Module Rawtoh pour la creation de boards interactifs. Fournit une interface web pour creer et gerer des boards avec elements drag & drop, et expose les interactions via JSON-RPC 2.0 sur WebSocket.

## Stack

- **Runtime** : Bun
- **Framework web** : Hono
- **Base de donnees** : PostgreSQL (Drizzle ORM)
- **Frontend** : React 19 + Vite + TanStack Router
- **Communication** : JSON-RPC 2.0 sur WebSocket (json-rpc-2.0 + ws)
- **Real-time** : SSE (Server-Sent Events)

## Fonctionnalites

- Authentification par SSO cookie Rawtoh (sous-domaine du hub), ou OIDC en auto-hébergé
- Gestion de boards par organisation (CRUD, layouts grille)
- Elements interactifs : texte, image, couleur, boutons cliquables
- Mise a jour en temps reel (SSE pour le navigateur, WebSocket pour les systemes externes)
- Médias : upload direct vers la bibliothèque de l'organisation sur le hub Rawtoh (SSO cookie), les boards référencent l'URL publique
- Connexion WebSocket au hub Rawtoh avec reconnexion automatique
- Installation self-service : le module provisionne lui-même l'instance Rawtoh via le token OIDC de l'utilisateur (scope `module:install`) — bouton "Install with Rawtoh"

## Variables d'environnement

| Variable | Description | Defaut |
|---|---|---|
| `SESSION_SECRET` | Secret pour les sessions | requis |
| `DATABASE_URL` | URL de connexion PostgreSQL | `postgres://rawtoh:rawtoh@localhost:10502/board` |
| `RAWTOH_APP_URL` | URL du hub Rawtoh (page de connexion) | origine de `RAWTOH_ISSUER` |
| `VITE_RAWTOH_API_URL` | URL de l'API du hub vue du navigateur, figée au build du front (médias) | `http://localhost:10000` |
| `VITE_RAWTOH_APP_URL` | URL de l'app du hub vue du navigateur, figée au build du front | `VITE_RAWTOH_API_URL` |
| `RAWTOH_CLIENT_ID` | Client ID OAuth Rawtoh — uniquement en auto-hébergé hors du domaine du hub (active OIDC) | — |
| `RAWTOH_CLIENT_SECRET` | Client Secret OAuth Rawtoh (idem) | — |
| `RAWTOH_ISSUER` | URL de l'issuer Rawtoh | requis |
| `RAWTOH_REDIRECT_URI` | URI de callback OAuth Rawtoh (mode OIDC) | — |
| `RAWTOH_SCOPES` | Scopes OAuth Rawtoh | `openid profile email` |
| `RAWTOH_WS_URL` | URL WebSocket du hub Rawtoh | `ws://127.0.0.1:10006` |
| `RAWTOH_MODULE_SLUG` | Slug de la definition de module dans Rawtoh (tester une copie locale sous un autre slug) | `board` |
| `APP_URL` | URL publique du frontend (pour CORS) | `http://localhost:10501` |

## Ports

| Service | Port | Description |
|---|---|---|
| API | `10500` | Serveur Hono (HTTP + SSE + WebSocket) |
| Web | `10501` | Frontend Vite (dev server) |
| PostgreSQL | `10502` | Base de donnees (expose `5432` en interne) |

## Developpement

```bash
cp .env.example .env
# Editer .env avec vos valeurs

docker compose -f docker-compose.dev.yml up -d   # PostgreSQL

bun install           # Tout le workspace, depuis n'importe ou dans le depot
bun run db:generate   # Generer les migrations
bun run db:migrate    # Appliquer les migrations
bun run dev           # Lancer en mode watch
```

## Deploiement k3s (production rawtoh.io)

Voir **[DEPLOYMENT.md](DEPLOYMENT.md)** pour les instructions completes (DNS, secrets, CI).

Le module se deploie dans le cluster k3s partage (namespace `rawtoh`) — overlay kustomize dans `deploy/k8s/`, manifests partages dans `deploy/k8s/module/` a la racine du depot :

```bash
export DOMAIN=rawtoh.io
kubectl kustomize deploy/k8s | envsubst '$DOMAIN' | kubectl apply -f -
```

Secrets crees une fois manuellement (`deploy/k8s/bootstrap/secrets.example.yaml`). La CI deploie automatiquement sur push `main` (secret `KUBE_CONFIG`, variable `DOMAIN`). TLS via le ClusterIssuer `letsencrypt-prod` du cluster, headers de securite via le middleware Traefik partage `rawtoh-security-headers@kubernetescrd`.

## Methodes RPC

Le module expose les methodes suivantes via JSON-RPC 2.0 :

### Elements
- `element.update_text` - Mettre a jour le texte d'un element
- `element.update_color` - Mettre a jour la couleur d'un element
- `element.update_image` - Mettre a jour l'image d'un element

### Boards
- `board.update_color` - Mettre a jour la couleur d'un board
- `board.update_image` - Mettre a jour l'image d'un board

### Evenements (event.subscribe)
- `board.click` - Clic sur un element du board
