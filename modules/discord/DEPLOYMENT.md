# Deployment

Module Discord deploys into the **shared rawtoh k3s cluster** (namespace `rawtoh`) — no change to the main `rawtoh-io/app` repo is required. Routing via Traefik, TLS via cert-manager. Deploys are automatic on push to `main`.

**Prerequisite:** the main cluster is up — see `DEPLOYMENT.md` in `rawtoh-io/app` (cert-manager issuer `letsencrypt-prod` and Traefik middleware `rawtoh-security-headers` must exist).

## Instructions

One-time setup, in order. Examples assume domain `rawtoh.io` — replace with yours.

### 1. DNS record

**Where:** your DNS provider.

**Example:** `discord.rawtoh.io  A  203.0.113.10` (same VPS IP as the main platform).

### 2. GitHub secret `KUBE_CONFIG`

**What:** the kubeconfig of the rawtoh cluster (the exact same value as in the main repo).

**Where:** this repo → _Settings → Secrets and variables → Actions → Secrets_.

### 3. GitHub variable `DOMAIN`

**Where:** this repo → _Settings → Secrets and variables → Actions → Variables_.

**Example:** `rawtoh.io`

### 4. Discord application (one, global)

On [discord.com/developers/applications](https://discord.com/developers/applications), create the Rawtoh application:

- **OAuth2** → copy Client ID / Client Secret, add the redirect `https://discord.rawtoh.io/callback/discord`.
- **Bot** → reset and copy the token; enable the **Server Members** and **Message Content** privileged intents.
- Past 100 servers, Discord requires app verification and approval of both privileged intents.

The three values go into the cluster secret below.

### 5. Cluster secret `discord-secrets`

**Where:** copy `deploy/k8s/bootstrap/secrets.example.yaml` → `deploy/k8s/bootstrap/secrets.yaml` (gitignored), fill it in, then `kubectl apply -f deploy/k8s/bootstrap/secrets.yaml`.

The module uses the platform's PostgreSQL (`postgres` Service, user `rawtoh`, password `POSTGRES_PASSWORD` from `rawtoh-secrets`). Create its database once, before the first deploy:

```sh
kubectl -n rawtoh exec deploy/postgres -- createdb -U rawtoh discord
```

**Example:**

```yaml
stringData:
  # Password of the platform's rawtoh user (POSTGRES_PASSWORD in rawtoh-secrets)
  DATABASE_URL: postgres://rawtoh:<POSTGRES_PASSWORD>@postgres:5432/discord
  SESSION_SECRET: <openssl rand -base64 32>
  # Encrypts the Ed25519 private keys at rest. Distinct from SESSION_SECRET:
  # rotating the session secret only logs users out, rotating this one makes
  # every stored identity undecryptable and forces a re-enrollment per account.
  ENCRYPTION_KEY: <openssl rand -base64 32>
  DISCORD_CLIENT_ID: "<application id>"
  DISCORD_CLIENT_SECRET: <from the OAuth2 page>
  DISCORD_BOT_TOKEN: <from the Bot page>
```

### 6. Non-secret config

**Where:** the shared `deploy/k8s/module/configmap.yaml` at the repository root, plus the module-specific keys patched in `deploy/k8s/kustomization.yaml` — committed in git. Nothing to edit: `$DOMAIN` is substituted at apply time (`DISCORD_REDIRECT_URI` is derived automatically).

### 7. Deploy

Push to `main` (CI does everything), or manually:

```sh
export DOMAIN=rawtoh.io
kubectl kustomize deploy/k8s | envsubst '$DOMAIN' | kubectl apply -f -
kubectl -n rawtoh rollout status deployment/discord-api
kubectl -n rawtoh rollout status deployment/discord-web
```

### 8. Verify

```sh
kubectl -n rawtoh get certificate discord-tls   # Ready=True (a minute or two)
curl -I https://discord.rawtoh.io               # 200 + security headers
```

## Operations

```sh
kubectl -n rawtoh logs -f deployment/discord-api
# Rollback (sha7 tags are kept on GHCR):
kubectl -n rawtoh set image deployment/discord-api api=ghcr.io/rawtoh-io/module-discord-api:production-<sha7>
```

## Self-hosting without k3s

Docker Compose standalone / external-proxy modes still work — see `README.md` and `.env.example`.
