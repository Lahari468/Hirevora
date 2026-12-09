import { PrismaClient } from "@prisma/client";

/**
 * Validates that TEST_DATABASE_URL is explicitly configured and points to an
 * isolated test database (never the development or production database).
 */
export function assertSafeTestDatabaseUrl(): string {
  const testUrl = process.env.TEST_DATABASE_URL?.trim();
  const devUrl = process.env.DATABASE_URL?.trim();

  if (!testUrl) {
    throw new Error(
      "TEST_DATABASE_URL is required for database integration tests. " +
        "Set TEST_DATABASE_URL to a dedicated PostgreSQL test database (e.g. postgresql://user@localhost:5432/hirevora_test)."
    );
  }

  if (devUrl && testUrl === devUrl) {
    throw new Error(
      "Refusing to run integration tests: TEST_DATABASE_URL must not match DATABASE_URL."
    );
  }

  let dbName = "";
  try {
    dbName = new URL(testUrl).pathname.replace(/^\//, "").toLowerCase();
  } catch {
    throw new Error("TEST_DATABASE_URL is not a valid PostgreSQL connection URL.");
  }

  if (!dbName.includes("test")) {
    throw new Error(
      `Refusing to run integration tests against "${dbName}": database name must contain "test".`
    );
  }

  return testUrl;
}

export function createTestPrismaClient(): PrismaClient {
  const url = assertSafeTestDatabaseUrl();
  // Ensure services importing utils/prismaClient.js also connect to TEST_DATABASE_URL.
  process.env.DATABASE_URL = url;
  return new PrismaClient({
    datasources: { db: { url } },
  });
}
