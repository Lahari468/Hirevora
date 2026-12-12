# Hirevora

**Hirevora** is a full-stack Recruitment & Applicant Tracking System (ATS) built with React, TypeScript, Node.js, Express, PostgreSQL (`pgvector`), and Prisma, featuring AI-powered resume parsing, hybrid semantic + skill job matching, and a grounded RAG recruitment assistant.

Hirevora brings candidates, recruiters, and platform administrators into one workspace for managing the hiring journey, from job discovery and applications to interviews, offers, and recruitment analytics.

### Live deployment

- **Frontend:** [hirevora.pages.dev](https://hirevora.pages.dev)
- **Backend API:** [hirevora.onrender.com](https://hirevora.onrender.com)

This repository contains a deployed project. The live environment may not have demo records or demo accounts enabled. Use demo data and accounts only in environments where they have been explicitly configured; do not assume public demo credentials exist.


## Key Capabilities

### Role-Based Workspaces
- **Candidate**: Job discovery & search, saved jobs, applications with status timelines, interview tracking, offer acceptance/rejection, messaging, notifications, analytics, PDF resume upload & AI skill extraction, hybrid job recommendations, and AI Career Assistant.
- **Recruiter**: Company profile, job creation & publishing (with required/preferred skills & experience ranges), ATS Kanban pipeline, applicant review, interview scheduling, offer management, messaging, analytics, applicant-only AI candidate ranking, and AI Hiring Assistant.
- **Administrator**: Platform analytics, user & company management, job monitoring, report moderation, audit logs, allowlisted documentation reindexing, and AI Platform Assistant.

### AI & Retrieval Architecture
- **AI Resume Parser & Skill Intelligence**: Extracts structured profile, education, experience, and technical skills from PDF resumes using Gemini (`gemini-3.5-flash-lite`), normalizes skills against the taxonomy, and requires candidate confirmation before saving.
- **Hybrid Job–Candidate Matching**: Combines 768-dimensional `pgvector` cosine similarity (`gemini-embedding-001`), weighted required/preferred skill overlap (with alias normalization), and experience fit (`0.50 * Semantic + 0.35 * Skill + 0.15 * Experience`).
- **Grounded RAG Assistant**: Role-authorized `pgvector` retrieval + structured database context + verified source citations with strict insufficient-context handling and conversation persistence.

### Security & Storage
- JWT access tokens + `HttpOnly` refresh-token cookies with automatic single-retry silent refresh.
- Strict RBAC and resource ownership checks across candidate, recruiter, and admin endpoints.
- Private resume storage (`local` in development, S3 / Cloudflare R2 required in production) streamed only through authenticated endpoints.
- Rate-limited authentication and assistant endpoints, Zod request validation, and Helmet security headers.

---

## Tech Stack

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, React Router, React Hook Form, Zod, Axios, Recharts, Lucide Icons
- **Backend**: Node.js, Express, TypeScript, Prisma ORM, Zod, bcrypt, jsonwebtoken, Multer, `@aws-sdk/client-s3`, `unpdf`
- **Database**: PostgreSQL 15+ with `pgvector`
- **Testing**: Vitest, React Testing Library, Supertest

---

## Project Structure

```text
Hirevora/
├── backend/
│   ├── prisma/
│   │   ├── migrations/      # Additive SQL migrations (including pgvector)
│   │   ├── schema.prisma    # PostgreSQL + pgvector data model
│   │   └── seed.ts          # Non-destructive, opt-in demo seed entrypoint
│   └── src/
│       ├── config/          # Validated env & constants
│       ├── controllers/     # HTTP route controllers
│       ├── middleware/      # Auth, RBAC, logging, error handling
│       ├── routes/          # Express API routes + Supertest specs
│       ├── seed/            # Idempotent demo seed engine & tests
│       ├── services/        # Business logic, AI/RAG, matching, storage
│       ├── utils/           # JWT, storage providers, PDF & skill helpers
│       └── validators/      # Zod request schemas
├── frontend/
│   ├── public/
│   │   ├── brand/           # Scalable Hirevora H/V SVG assets
│   │   └── favicon.svg
│   └── src/
│       ├── components/      # UI primitives, layout, assistant, role widgets
│       ├── context/         # AuthContext, ToastContext
│       ├── hooks/           # Data fetching hooks
│       ├── navigation/      # Role-based sidebar configuration
│       ├── pages/           # Candidate, Recruiter, Admin, and Auth pages
│       ├── routes/          # ProtectedRoute & RoleRoute guards
│       ├── services/        # Axios API client & typed service modules
│       └── types/           # Shared TypeScript interfaces
├── DEPLOYMENT.md            # Production deployment & hardening guide
└── README.md
```

---

## Local Development Setup

### Prerequisites
- Node.js 22 (see `backend/package.json`)
- PostgreSQL 15+ with `pgvector` installed

### 1. Backend
```bash
cd backend
npm install
cp .env.example .env
# Configure values from .env.example: DATABASE_URL, JWT_SECRET,
# JWT_REFRESH_SECRET (both 32+ chars), storage, and optional AI settings.
npx prisma generate
npx prisma migrate dev
npm run dev
```
Backend runs at `http://localhost:5000` (`GET /api/health`).

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```
Frontend runs at `http://localhost:5173`.

### 3. Optional Demo Seed Data (Development Only)
The demo seed is **non-destructive**, **idempotent**, and **disabled by default**:
```bash
cd backend
# In the ignored backend/.env, set ENABLE_DEMO_SEED=true and choose a
# local-only DEMO_SEED_PASSWORD. Leave ENABLE_DEMO_ADMIN=false unless needed.
npm run prisma:seed
```
The seed creates reserved `@hirevora.demo` users and fictional hiring data with a password you provide locally. Keep `ENABLE_DEMO_SEED=false` and `ENABLE_DEMO_ADMIN=false` in production; the seed refuses to run when `NODE_ENV=production`. Never publish the demo password or seed it into a live database unless you have explicitly reviewed and configured a safe, isolated demo environment.

### Optional Production Demo Access

Production demo records use a separate guarded command. It is never run during build or server startup, and public demo access is disabled by default. Before using it, review [the production demo procedure](./DEPLOYMENT.md#optional-production-demo-data) and take a verified database backup. This creates fictional Candidate and Recruiter sessions only; an Admin demo is not provided because Admin APIs are platform-wide. Demo sessions are labeled and enforced as read-only. The live UI entry point stays hidden until `VITE_ENABLE_DEMO_ACCESS=true` is set for a frontend build and the backend demo access flag is enabled.

---

## Testing & Quality Checks

### Backend
```bash
cd backend
npm run typecheck
npm run build
npm test
```

### Frontend
```bash
cd frontend
npm run typecheck
npm run build
npm test
```

---

## Deployment

See [backend/.env.example](./backend/.env.example) for backend configuration references, [DEPLOYMENT.md](./DEPLOYMENT.md) for production environment variables, S3/R2 private storage configuration, CORS & `SameSite` cookie settings, and Prisma migration commands, and [backend/TESTING.md](./backend/TESTING.md) for database integration-test setup.
