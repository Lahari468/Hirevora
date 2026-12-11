# Hirevora — Production Deployment Guide

This guide documents the production build, environment configuration, database migration, private storage, and security hardening requirements for deploying Hirevora.

---

## 1. Prerequisites

- **Node.js**: 20+
- **PostgreSQL**: 15+ with the `pgvector` extension enabled (`CREATE EXTENSION IF NOT EXISTS vector;`)
- **Object Storage**: Private S3-compatible bucket (AWS S3 or Cloudflare R2) — local disk storage is rejected when `NODE_ENV=production`
- **AI Provider**: Google Gemini API key (if AI resume parsing, embeddings, or RAG assistant features are enabled)

---

## 2. Environment Variables

### Backend (`backend/.env`)

| Variable | Required in Production | Description |
| --- | --- | --- |
| `NODE_ENV` | Yes (`production`) | Enables strict production validation and secure cookie defaults |
| `PORT` | Yes (default `5000`) | HTTP listen port |
| `FRONTEND_URL` | Yes | Primary frontend HTTPS origin (e.g. `https://app.example.com`) |
| `CORS_ORIGINS` | Optional | Comma-separated additional explicit `https://` origins (wildcards disallowed) |
| `DATABASE_URL` | Yes | PostgreSQL connection string (`postgresql://...`) |
| `JWT_SECRET` | Yes | Random secret >= 32 characters (placeholders rejected) |
| `JWT_REFRESH_SECRET` | Yes | Random secret >= 32 characters (placeholders rejected) |
| `JWT_ACCESS_EXPIRES_IN` | Recommended (`15m`) | Access token TTL |
| `JWT_REFRESH_EXPIRES_IN` | Recommended (`7d`) | Refresh token TTL |
| `COOKIE_SAME_SITE` | Recommended | `strict`, `lax`, or `none` (`none` for separate frontend/backend origins over HTTPS) |
| `COOKIE_SECURE` | Yes (`true`) | Must be `true` when `COOKIE_SAME_SITE=none` |
| `STORAGE_PROVIDER` | Yes (`s3`) | `local` is blocked in production |
| `S3_BUCKET` | Yes | Private bucket name |
| `S3_REGION` | Yes | `auto` for Cloudflare R2, or AWS region (e.g. `us-east-1`) |
| `S3_ENDPOINT` | R2 / Custom S3 | S3-compatible endpoint URL (e.g. `https://<account>.r2.cloudflarestorage.com`) |
| `S3_ACCESS_KEY_ID` | Yes | Private bucket access key ID |
| `S3_SECRET_ACCESS_KEY` | Yes | Private bucket secret key |
| `S3_FORCE_PATH_STYLE` | Optional (`false`) | Set `true` if required by custom S3-compatible provider |
| `AI_PROVIDER` | Optional (`gemini`) | `none`, `gemini`, or `openai` |
| `AI_API_KEY` | When AI enabled | Backend-only API key (never exposed to frontend) |
| `AI_MODEL` | When AI enabled | e.g. `gemini-3.5-flash-lite` |
| `AI_TIMEOUT_MS` | Optional (`20000`) | Request timeout in milliseconds (1000–60000) |
| `AI_EMBEDDING_PROVIDER` | Optional (`gemini`) | `none`, `gemini`, or `openai` |
| `AI_EMBEDDING_MODEL` | Optional | `gemini-embedding-001` |
| `AI_EMBEDDING_DIMENSIONS` | Optional (`768`) | Must match pgvector column dimensions (`768`) |
| `ENABLE_DEMO_SEED` | **No (`false`)** | Must remain `false` in production |
| `ENABLE_DEMO_ADMIN` | **No (`false`)** | Must remain `false` in production |

### Frontend (`frontend/.env`)

| Variable | Required | Description |
| --- | --- | --- |
| `VITE_API_URL` | Yes | Backend API base URL (e.g. `https://api.example.com`) |
| `VITE_API_TIMEOUT` | Optional | Axios timeout in milliseconds (default `30000`) |

---

## 3. Build and Start Commands

### Backend
```bash
cd backend
npm ci
npx prisma generate
npm run build
npm start
```

### Frontend
```bash
cd frontend
npm ci
npm run build
# Serve frontend/dist as static assets with SPA fallback to index.html
```

---

## 4. Database & Migration Procedure

1. Ensure the target PostgreSQL instance has `pgvector` available (`CREATE EXTENSION IF NOT EXISTS vector;`).
2. Run Prisma migrations in production (never use `prisma migrate dev` or `prisma db push` in production):
   ```bash
   cd backend
   npx prisma migrate deploy
   ```
3. Verify `CandidateEmbedding`, `JobEmbedding`, and `RagDocumentChunk` tables and their 768-dimensional `vector(768)` HNSW indexes are present.
4. After deployment, an `ADMIN` user can index allowlisted platform documentation via `POST /api/assistant/docs/reindex`.

---

## 5. Private Storage Setup (S3 / Cloudflare R2)

- Create a **private** bucket (block all public access; do not attach public bucket policies).
- Resumes are stored under `resumes/<resumeId>.pdf` and streamed strictly through authenticated endpoints:
  - `GET /api/candidates/me/resumes/:id/file`
  - `GET /api/recruiters/resumes/:id/file`
- Never enable public `/uploads` static serving.

---

## 6. CORS & Refresh-Token Cookie Configuration

- Hirevora uses an `HttpOnly` `refreshToken` cookie with `withCredentials: true`.
- **Same-origin / reverse-proxy setup**: Set `COOKIE_SAME_SITE=lax` (or `strict`) and `COOKIE_SECURE=true`.
- **Cross-origin setup** (e.g. `https://app.example.com` -> `https://api.example.com`):
  - Set `FRONTEND_URL=https://app.example.com` (and any additional explicit origins in `CORS_ORIGINS`).
  - Set `COOKIE_SAME_SITE=none` and `COOKIE_SECURE=true`.
  - Wildcard (`*`) origins are rejected when credentials are enabled.
- `POST /api/auth/logout` clears the cookie using matching `httpOnly`, `secure`, `sameSite`, and `path` attributes.

---

## 7. Health-Check Endpoints

- `GET /health` -> `200 { "status": "ok" }`
- `GET /api/health` -> `200` (excluded from global API rate limiter)

---

## 8. Staging Deployment Checklist

- [ ] Provision managed PostgreSQL with `pgvector` enabled.
- [ ] Create private S3/R2 bucket with public access blocked.
- [ ] Generate unique 32+ character `JWT_SECRET` and `JWT_REFRESH_SECRET`.
- [ ] Configure `FRONTEND_URL`, `CORS_ORIGINS`, `COOKIE_SAME_SITE`, and `COOKIE_SECURE=true`.
- [ ] Run `npx prisma migrate deploy` against staging database.
- [ ] Verify `/api/health` returns `200`.
- [ ] Verify login, silent `/api/auth/refresh`, and `/api/auth/logout` cookie clearing in browser DevTools.
- [ ] Verify private PDF resume upload and authenticated download.
- [ ] Verify `AI_PROVIDER` resume analysis, recommendations, and `/api/assistant/chat`.

---

## 9. Rollback & Security Precautions

- **Rollback**: Keep previous build artifacts/container tags; additive Prisma migrations preserve existing tables. Avoid destructive down-migrations on live data; restore from pre-deployment database snapshot if schema rollback is required.
- **Security**:
  - Never commit `.env` files, API keys, or service credentials.
  - Keep `ENABLE_DEMO_SEED=false` and `ENABLE_DEMO_ADMIN=false` in production.
  - Ensure `NODE_ENV=production` behind HTTPS/TLS termination (`trust proxy` is enabled).
