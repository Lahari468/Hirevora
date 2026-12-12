# Hirevora — Production Deployment Guide

This guide documents the selected production deployment architecture for Hirevora:

- **Frontend**: Cloudflare Pages (`frontend/`)
- **Backend**: Render Web Service (`backend/`)
- **Database**: Neon Managed PostgreSQL with `pgvector`
- **Private Resume Storage**: Cloudflare R2 (S3-compatible private bucket)

---

## 1. Cloudflare Pages (Frontend)

### Build Settings
- **Repository**: `https://github.com/Lahari468/Hirevora`
- **Production branch**: `main`
- **Root directory**: `frontend`
- **Build command**: `npm ci && npm run build`
- **Build output directory**: `dist` (resolves to `frontend/dist`)
- **SPA Routing**: [frontend/public/_redirects](./frontend/public/_redirects) (`/* /index.html 200`) is automatically copied into `frontend/dist/_redirects` so direct navigation to nested routes (e.g. `/candidate/jobs`, `/recruiter/assistant`) resolves cleanly.

### Frontend Environment Variables
| Variable | Requirement | Example / Notes |
| --- | --- | --- |
| `VITE_API_URL` | **Required** | Render backend URL (e.g. `https://hirevora-api.onrender.com`) |
| `VITE_API_TIMEOUT` | Optional | Production requests use a 70s minimum to allow Render Free cold starts; larger configured values are honored. Development defaults to 30s. |

> Never place backend secrets (`JWT_SECRET`, `AI_API_KEY`, `S3_SECRET_ACCESS_KEY`, `DATABASE_URL`) in `VITE_*` variables.

---

## 2. Neon (PostgreSQL + `pgvector`)

### Setup & Connection URLs
1. Create a Neon project and database (PostgreSQL 15/16+).
2. Confirm `pgvector` is available (the Prisma migration `20261209102000_add_pgvector_embeddings_and_job_skill_required` executes `CREATE EXTENSION IF NOT EXISTS vector;`).
3. **Pooled vs. Direct Connection String**:
   - Neon provides a **pooled** connection string (`-pooler` in hostname) and a **direct** connection string (without `-pooler`).
   - Prisma migrations (`npx prisma migrate deploy`) use PostgreSQL advisory locks, which require a **direct** (non-pooled) connection string.
   - **Recommended on a single Render instance**: Either set `DATABASE_URL` to the Neon direct connection string (with `?sslmode=require`), or use the pooled URL for `DATABASE_URL` at runtime and supply the direct connection string when running `npx prisma migrate deploy`.

### Migration Command
Never run `prisma migrate dev` or `prisma db push` against staging/production. Run:
```bash
cd backend
npx prisma migrate deploy
```
This applies all committed migrations in `backend/prisma/migrations/`, including `pgvector`, `CandidateEmbedding`, `JobEmbedding`, and `RagDocumentChunk` (768-dimensional `vector(768)` columns and HNSW cosine indexes).

---

## 3. Cloudflare R2 (Private Resume Storage)

1. Create a **private** R2 bucket (e.g. `hirevora-resumes-prod`) with public access disabled and no `r2.dev` public subdomain enabled.
2. Create an R2 API Token with **Object Read & Write** permissions scoped strictly to that bucket.
3. Resumes are stored under `resumes/<resumeId>.pdf` and streamed only via authenticated backend endpoints (`/api/candidates/me/resumes/:id/file` and `/api/recruiters/resumes/:id/file`).

### R2 Environment Variables
| Variable | Requirement | Value / Format |
| --- | --- | --- |
| `STORAGE_PROVIDER` | **Required** | `s3` (`local` is rejected in `NODE_ENV=production`) |
| `S3_BUCKET` | **Required** | Your private R2 bucket name |
| `S3_REGION` | **Required for R2** | `auto` |
| `S3_ENDPOINT` | **Required for R2** | `https://<CLOUDFLARE_ACCOUNT_ID>.r2.cloudflarestorage.com` |
| `S3_ACCESS_KEY_ID` | **Required** | R2 API token Access Key ID |
| `S3_SECRET_ACCESS_KEY` | **Required** | R2 API token Secret Access Key |
| `S3_FORCE_PATH_STYLE` | Optional | `false` (default) |

---

## 4. Render (Backend Web Service)

### Service Settings
- **Root directory**: `backend`
- **Runtime**: Node 22 LTS (pinned via `.node-version` and `backend/package.json` `engines.node: "22.x"`)
- **Build command**: `npm ci --include=dev && npm run build` *(uses `--include=dev` so `typescript`, `@types/node`, and `prisma` are installed even when `NODE_ENV=production` is set; runs `prisma generate && tsc -p tsconfig.build.json`)*
- **Pre-deploy command** *(if using Render paid plan pre-deploy hook)*: `npx prisma migrate deploy`
- **Start command**: `npm start` *(runs `prisma migrate deploy` before `node dist/server.js`, then binds to Render's injected `PORT`)*
- **Health check path**: `/api/health` *(returns `200`; skipped by API rate limiter. `GET /health` also returns `200 { "status": "ok" }`)*

### Backend Environment Variables

#### Core & Security
| Variable | Requirement | Notes |
| --- | --- | --- |
| `NODE_ENV` | **Required** | `production` |
| `PORT` | Injected by Render | Automatically provided by Render (`env.PORT` default `5000` locally) |
| `DATABASE_URL` | **Required** | Neon PostgreSQL connection string (`?sslmode=require`) |
| `JWT_SECRET` | **Required** | Random string >= 32 chars (placeholders rejected at startup) |
| `JWT_REFRESH_SECRET` | **Required** | Random string >= 32 chars (placeholders rejected at startup) |
| `JWT_ACCESS_EXPIRES_IN` | Optional | `15m` (default) |
| `JWT_REFRESH_EXPIRES_IN` | Optional | `7d` (default) |

#### CORS & Cross-Origin Refresh Cookies (Cloudflare Pages <-> Render)
| Variable | Requirement | Notes |
| --- | --- | --- |
| `FRONTEND_URL` | **Required** | Cloudflare Pages URL (e.g. `https://hirevora.pages.dev` or `https://app.yourdomain.com`) |
| `CORS_ORIGINS` | Optional | Comma-separated additional explicit `https://` origins (e.g. custom domain + preview URL). Wildcards (`*`) are rejected. |
| `COOKIE_SAME_SITE` | **Required for cross-origin** | `none` when Cloudflare Pages and Render are on different domains; `lax` or `strict` if sharing a custom parent domain/reverse proxy. |
| `COOKIE_SECURE` | **Required when `SameSite=none`** | `true` (default in `NODE_ENV=production`) |

#### AI & RAG Configuration
| Variable | Requirement | Notes |
| --- | --- | --- |
| `AI_PROVIDER` | Optional (`gemini`) | `gemini`, `openai`, or `none` |
| `AI_API_KEY` | **Required if AI enabled** | Backend-only Gemini API key |
| `AI_MODEL` | **Required if AI enabled** | `gemini-3.5-flash-lite` |
| `AI_TIMEOUT_MS` | Optional | `20000` (default) |
| `AI_EMBEDDING_PROVIDER` | Optional (`gemini`) | `gemini`, `openai`, or `none` |
| `AI_EMBEDDING_MODEL` | Optional | `gemini-embedding-001` |
| `AI_EMBEDDING_DIMENSIONS` | Optional | `768` (must match `vector(768)` columns) |

#### Demo Seed Guard (Keep Disabled in Production)
| Variable | Requirement | Notes |
| --- | --- | --- |
| `ENABLE_DEMO_SEED` | Optional | Must be `false` (or unset) in production |
| `ENABLE_DEMO_ADMIN` | Optional | Must be `false` (or unset) in production |

### Optional Production Demo Data

The regular `prisma:seed` command remains forbidden in production. A separate command is available for a one-time, operator-initiated additive seed; it is never part of Render startup. No production seeding was run for this change.

Before insertion:

1. Confirm all pending migrations have been applied using the normal reviewed production release process, and verify `pgvector` is available.
2. Take and verify a Neon backup/restore point. Decide on a stable namespace such as `hirevora-public-demo-v1`; changing it creates another separate demo dataset.
3. Run the seed only from a trusted operator environment with the production `DATABASE_URL` supplied through a secret manager. Do not paste it into source, logs, chat, or shell history. The password is a random private value of at least 32 characters and is never logged or shown in the UI.

```bash
cd backend
NODE_ENV=production \
ENABLE_PRODUCTION_DEMO_SEED=true \
CONFIRM_PRODUCTION_DEMO_SEED=true \
DEMO_DATA_NAMESPACE=hirevora-public-demo-v1 \
PRODUCTION_DEMO_PASSWORD='<private random value of at least 32 characters>' \
npm run prisma:seed:production-demo
```

The two independent flags, production mode, stable namespace, and password are all required. The transaction serializes reruns for the namespace, uses deterministic IDs, rejects reserved email/application collisions, and performs create-only inserts. It never updates or deletes existing rows. Review the returned created/existing counts; any collision or failed verification rolls the transaction back. The legacy seed flags above remain disabled.

Only after reviewing the inserted dataset, explicitly enable both access gates:

- Backend Render environment: `ENABLE_PUBLIC_DEMO_ACCESS=true` and the same `DEMO_DATA_NAMESPACE`.
- Frontend build environment: `VITE_ENABLE_DEMO_ACCESS=true`, then deploy that frontend build through the normal review process.

The entry point provides only Candidate and Recruiter demo sessions. Every write-method API request from a demo token is blocked except demo session creation, refresh, and logout. Recommendation endpoints are also disabled for demos because their current GET implementations can write embeddings. Candidate applications are account-scoped, recruiter listings are company/job-owner scoped, and real candidates are prevented from applying to demo listings. There is no Admin demo: Admin dashboards and moderation APIs are platform-wide and cannot safely be isolated by this read-only demo mode. Real Admin analytics may include demo records in aggregate totals.

---

## 5. Post-Deploy Verification Checklist

1. Confirm Render health check `/api/health` is green (`200`).
2. Confirm Cloudflare Pages root and nested routes (e.g. `/login`, `/candidate/jobs`, `/recruiter/assistant`) load without 404.
3. Verify login sets `HttpOnly; Secure; SameSite=None` `refreshToken` cookie and silent `/api/auth/refresh` succeeds across origins.
4. Verify `POST /api/auth/logout` clears `refreshToken` with matching cookie attributes.
5. Verify private PDF resume upload to R2 and authenticated download via `/api/candidates/me/resumes/:id/file`.
6. If using the RAG Assistant, sign in as an `ADMIN` user and run `POST /api/assistant/docs/reindex` once to index allowlisted platform documentation.

---

## 6. Rollback & Security Precautions

- **Rollback**: Re-deploy the previous Render deploy and Cloudflare Pages deployment from their dashboards. All Prisma migrations are additive; avoid destructive manual SQL against production.
- **Security**: Never commit `.env` files, rotate secrets immediately if exposed, and keep `ENABLE_DEMO_SEED=false` in production.
