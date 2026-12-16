# Deployment

Module Board deploys into the **shared rawtoh k3s cluster** (namespace `rawtoh`) — no change to the main `rawtoh-io/app` repo is required. Routing via Traefik, TLS via cert-manager. Deploys are automatic on push to `main`.

**Prerequisite:** the main cluster is up — see `DEPLOYMENT.md` in `rawtoh-io/app` (cert-manager issuer `letsencrypt-prod` and Traefik middleware `rawtoh-security-headers` must exist).

## Instructions

One-time setup, in order. Examples assume domain `rawtoh.io` — replace with yours.

### 1. DNS record

**Where:** your DNS provider.

**Example:** `board.rawtoh.io  A  203.0.113.10` (same VPS IP as the main platform).

### 2. GitHub secret `KUBE_CONFIG`

**What:** the kubeconfig of the rawtoh cluster (base64) — defined **once at the organization level**, shared with the main repo.

**Where:** org → _Settings → Secrets and variables → Actions → Secrets_ (repository access must include this repo). Do **not** create a repo-level `KUBE_CONFIG`: a repository secret shadows the organization one.

### 3. GitHub variable `DOMAIN`

**Where:** this repo → _Settings → Secrets and variables → Actions → Variables_.

**Example:** `rawtoh.io`

### 4. Cluster secret `board-secrets`

**Where:** copy `deploy/k8s/bootstrap/secrets.example.yaml` → `deploy/k8s/bootstrap/secrets.yaml` (gitignored), fill it in, then `kubectl apply -f deploy/k8s/bootstrap/secrets.yaml`.

The module uses the platform's PostgreSQL (`postgres` Service, user `rawtoh`, password `POSTGRES_PASSWORD` from `rawtoh-secrets`). Create its database once, before the first deploy:

```sh
kubectl -n rawtoh exec deploy/postgres -- createdb -U rawtoh board
```

**Example:**

```yaml
stringData:
  # Password of the platform's rawtoh user (POSTGRES_PASSWORD in rawtoh-secrets)
  DATABASE_URL: postgres://rawtoh:<POSTGRES_PASSWORD>@postgres:5432/board
  SESSION_SECRET: <openssl rand -base64 32>
  # Encrypts the Ed25519 private keys at rest. Distinct from SESSION_SECRET:
  # rotating the session secret only logs users out, rotating this one makes
  # every stored identity undecryptable and forces a re-enrollment per org.
  ENCRYPTION_KEY: <openssl rand -base64 32>
```

### 5. Non-secret config

**Where:** the shared `deploy/k8s/module/configmap.yaml` at the repository root, plus the module-specific values in `deploy/k8s/values.yaml` — committed in git. Nothing to edit: `$DOMAIN` is substituted at apply time.

### 6. Deploy

Push to `main` (CI does everything), or manually:

```sh
export DOMAIN=rawtoh.io
kubectl kustomize deploy/k8s | envsubst '$DOMAIN' | kubectl apply -f -
kubectl -n rawtoh rollout status deployment/board-api
kubectl -n rawtoh rollout status deployment/board-web
```

### 7. Verify

```sh
kubectl -n rawtoh get certificate board-tls   # Ready=True (a minute or two)
curl -I https://board.rawtoh.io               # 200 + security headers
```

Media is not stored by the module: the SPA uploads to the organization's media library on the hub (`POST <hub>/api/o/:orgId/media`, cookie SSO) and boards reference the resulting `rawtoh.media` URLs. Nothing to provision here.

## Operations

```sh
kubectl -n rawtoh logs -f deployment/board-api
# Rollback (sha7 tags are kept on GHCR):
kubectl -n rawtoh set image deployment/board-api api=ghcr.io/rawtoh-io/module-board-api:production-<sha7>
```
