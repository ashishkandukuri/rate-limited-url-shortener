# Rate-Limited URL Shortener

A production-ready backend URL shortener built with Node.js, TypeScript, Express, PostgreSQL, Redis, JWT authentication, and Argon2id password hashing — containerized with Docker and verified with GitHub Actions CI.

## Architecture Overview

```text
Host (http://localhost:3000)
        │
        ▼
┌─────────────────────────────────────────────┐
│    Docker network: url_shortener_net        │
│                                             │
│    ┌──────────────┐                         │
│    │     app      │  (port 3000 published)  │
│    └──┬────────┬──┘                         │
│       │        │                            │
│       ▼        ▼                            │
│   postgres   redis   (internal ONLY)        │
│    :5432     :6379                          │
│      │         │                            │
│      ▼         ▼                            │
│ postgres_data  redis_data (named volumes)   │
└─────────────────────────────────────────────┘
```

- **app**: Multi-stage Node.js 26 LTS (`node:26-slim`) image running compiled `dist/server.js` as non-root user `node`.
- **postgres**: PostgreSQL 16 (`postgres:16-alpine`) initialized from `./migrations` (read-only mount) on first start, persisted in `postgres_data`.
- **redis**: Redis 7 (`redis:7-alpine`) with AOF persistence (`--appendonly yes`), persisted in `redis_data`.
- PostgreSQL and Redis are **not** published to the host network; only `app` exposes port `3000`.

## Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (with Docker Compose v2+)
- [Node.js 26 LTS](https://nodejs.org/) (optional, for local dev/testing outside Docker)

## Environment Configuration

Copy the Docker env template and fill in strong values (never commit `.env.docker`):

```powershell
Copy-Item .env.docker.example .env.docker
```

Generate a strong `JWT_SECRET` (minimum 32 bytes):

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Required variables in `.env.docker`:
- `PORT` (default `3000`)
- `BASE_URL` (default `http://localhost:3000`)
- `POSTGRES_USER` (default `postgres`)
- `POSTGRES_PASSWORD` (**required**)
- `POSTGRES_DB` (default `url_shortener`)
- `JWT_SECRET` (**required**, minimum 32 bytes)
- `JWT_EXPIRES_IN` (default `15m`)

> Local development uses `.env` (with `localhost`) and is completely separate from `.env.docker`.

## Quick Start (PowerShell)

### Build & Start All Services

```powershell
docker compose --env-file .env.docker up -d --build
```

### Check Container Health

```powershell
docker compose --env-file .env.docker ps
Invoke-RestMethod http://localhost:3000/health
```

### Build Only the App Image

```powershell
docker build -t rate-limited-url-shortener:local .
```

### Stop Containers (Keeps Data Safe)

```powershell
docker compose --env-file .env.docker down
```

> Do **not** add `-v` unless you intentionally want to delete the `postgres_data` and `redis_data` volumes.

### Restart Containers

```powershell
docker compose --env-file .env.docker restart
```

## Inspect Logs

```powershell
docker compose --env-file .env.docker logs --tail=50
docker compose --env-file .env.docker logs -f app
docker compose --env-file .env.docker logs postgres
docker compose --env-file .env.docker logs redis
```

## API Smoke Test (PowerShell)

```powershell
# Health check
Invoke-RestMethod http://localhost:3000/health

# Register (password must be 12-128 characters)
$email = "user@example.com"
$password = "StrongPassword123!"
Invoke-RestMethod -Method Post -Uri http://localhost:3000/api/auth/register `
  -ContentType "application/json" `
  -Body (@{ email = $email; password = $password } | ConvertTo-Json)

# Login
$login = Invoke-RestMethod -Method Post -Uri http://localhost:3000/api/auth/login `
  -ContentType "application/json" `
  -Body (@{ email = $email; password = $password } | ConvertTo-Json)

# Create short URL
$created = Invoke-RestMethod -Method Post -Uri http://localhost:3000/api/urls `
  -ContentType "application/json" `
  -Headers @{ Authorization = "Bearer $($login.accessToken)" } `
  -Body (@{ url = "https://nodejs.org/" } | ConvertTo-Json)

# Verify 302 redirect (without following)
curl.exe -s -i "http://localhost:3000/$($created.shortCode)"
```

## Running Tests & CI Checks Locally

> Note: On Windows PowerShell, use `npm.cmd` if script execution policy blocks `npm.ps1`.

```powershell
# Install dependencies strictly from lockfile
npm ci

# Typecheck & build
npm run typecheck
npm run build

# Unit tests (requires env vars matching tests/setup.ts)
$env:DATABASE_URL="postgresql://postgres:dummy@localhost:5432/url_shortener_test"
$env:REDIS_URL="redis://localhost:6379/1"
$env:JWT_SECRET="local-unit-test-jwt-secret-must-be-at-least-32-bytes"
npm run test:unit

# Full test suite & coverage (requires local Postgres url_shortener_test + Redis DB /1)
npm run test:run
npm run test:coverage
```

## Database Backup & Restore

```powershell
# Backup PostgreSQL
docker compose --env-file .env.docker exec -T postgres pg_dump -U postgres url_shortener > backup.sql

# Restore PostgreSQL
Get-Content backup.sql | docker compose --env-file .env.docker exec -T postgres psql -U postgres -d url_shortener

# Apply a future migration manually (e.g., 003_example.sql)
Get-Content migrations/003_example.sql | docker compose --env-file .env.docker exec -T postgres psql -U postgres -d url_shortener
```

## Troubleshooting

| Symptom | Likely Cause | Fix |
| :--- | :--- | :--- |
| `ECONNREFUSED 127.0.0.1:5432` inside Docker | Using `localhost` instead of service name | Ensure `DATABASE_URL` uses `@postgres:5432` and `REDIS_URL` uses `redis://redis:6379` |
| `JWT_SECRET must be configured with at least 32 bytes` | Missing or short secret | Set a 32+ byte `JWT_SECRET` in `.env.docker` |
| `Set POSTGRES_PASSWORD in your env file` | Forgot `--env-file .env.docker` | Pass `--env-file .env.docker` to `docker compose` |
| Port `3000` already in use | Local dev server is running | Stop the local server or change `PORT` in `.env.docker` |
| `npm.ps1 cannot be loaded` in PowerShell | Execution policy restriction | Use `npm.cmd` or run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |
| Check exact healthcheck output | Container shows `unhealthy` | `docker inspect --format="{{json .State.Health}}" url-shortener-app` |

## Live Deployment

- **Public API URL:** `https://rate-limited-url-shortener-ya41.onrender.com`
- **Health Check:** `https://rate-limited-url-shortener-ya41.onrender.com/health`
- **Cloud Platform:** Render (Singapore region)
  - **Web Service:** Docker runtime (multi-stage `Dockerfile`, Free tier — $0/mo)
  - **PostgreSQL:** Managed PostgreSQL 16 (private internal URL, Free tier — expires after 30 days)
  - **Redis:** Render Key Value (private internal URL, Free tier — 25MB RAM, no persistence)
- **TLS / HTTPS:** Automatic Render-managed TLS certificate with `301` HTTP → HTTPS redirection.

### Real Measured Latency (Render Free Tier)
- `GET /health` (cold start after sleep): >30s
- `GET /health` (warm): `0.645s`
- `GET /:shortCode` (cache miss): `0.726s`
- `GET /:shortCode` (Redis cache hit): `0.425s` *(~41% faster)*

### Known Hosting Limitations & Cost
- **Estimated monthly cost:** **$0/month** on Render Free tiers.
- **Cold starts:** Free Web Service spins down after ~15 min idle (30–60s wake-up).
- **Database expiry:** Free PostgreSQL expires after 30 days — export backups with `pg_dump` before expiry (see Database Backup & Restore below).
- **Redis persistence:** Free Key Value has 25MB RAM and resets on restart (safe for cache + rate limiting).

### Production Observability
- Lightweight structured JSON request logger in [request-logger.middleware.ts](src/middleware/request-logger.middleware.ts) (logs `timestamp`, `level`, `method`, `path`, `status`, `durationMs` — never headers, bodies, passwords, or JWTs).
- Live logs and CPU/RAM/DB/Redis metrics available in Render Dashboard (**Logs** and **Metrics** tabs).
- `app.set('trust proxy', 1)` enabled in [app.ts](src/app.ts) so rate limiting uses the real client IP behind Render's proxy.

## CI/CD

GitHub Actions workflow at [.github/workflows/ci.yml](.github/workflows/ci.yml) runs on pushes and pull requests to `main`:
1. Spins up ephemeral PostgreSQL 16 (`url_shortener_test`) and Redis 7 service containers.
2. Runs `npm ci`, `npm run typecheck`, and `npm run build`.
3. Applies `migrations/001_create_urls.sql` and `migrations/002_add_users_and_analytics.sql`.
4. Runs `npm run test:unit`, `npm run test:integration`, and `npm run test:coverage`.
5. Builds the Docker image with Buildx caching (`push: false`).
6. On `push` to `main` (only after all checks pass), triggers Render deployment using the `RENDER_DEPLOY_HOOK_URL` GitHub Actions secret.
