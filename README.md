# Hirevora

**Hirevora** is a full-stack Recruitment & Applicant Tracking System (ATS) built with React, TypeScript, Node.js, Express, PostgreSQL (`pgvector`), and Prisma, featuring AI-powered resume parsing, hybrid semantic + skill job matching, and a grounded RAG recruitment assistant.

---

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
- Node.js 20+
- PostgreSQL 15+ with `pgvector` installed

### 1. Backend
```bash
cd backend
npm install
cp .env.example .env
# Configure DATABASE_URL, JWT_SECRET, JWT_REFRESH_SECRET (32+ chars), and optional AI_API_KEY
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
ENABLE_DEMO_SEED=true ENABLE_DEMO_ADMIN=true DEMO_SEED_PASSWORD="YourLocalDemoPassword123!" npm run prisma:seed
```
Demo accounts created use `@hirevora.demo` emails (`candidate1@hirevora.demo`, `recruiter1@hirevora.demo`, and optionally `admin@hirevora.demo`).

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

See [DEPLOYMENT.md](./DEPLOYMENT.md) for production environment variables, S3/R2 private storage configuration, CORS & `SameSite` cookie settings, and Prisma migration commands.
