# Hirevora Backend Testing Guide

## Unit & Route Security Tests (Default)
Runs with mocked Prisma at the module boundary (no database required):

```bash
cd backend
npm test
```

## Isolated PostgreSQL Integration Tests
Integration tests validate real PostgreSQL constraints, cascades, resume ownership, and recruiter application isolation against a **dedicated test database** (`TEST_DATABASE_URL`).

Safety guardrails in `src/test/integrationDb.ts`:
- `TEST_DATABASE_URL` must be set explicitly.
- `TEST_DATABASE_URL` must **not** equal `DATABASE_URL`.
- The target database name must include `test` (e.g. `hirevora_test`).
- Tests only delete records they created (`createdUserIds`, `createdCompanyIds`).

### Setup & Run
```bash
# 1. Create a dedicated local test database once
createdb hirevora_test

# 2. Push/migrate schema to the test database
DATABASE_URL="postgresql://lahari@localhost:5432/hirevora_test" npx prisma migrate deploy

# 3. Run integration tests
TEST_DATABASE_URL="postgresql://lahari@localhost:5432/hirevora_test" npm run test:integration
```
