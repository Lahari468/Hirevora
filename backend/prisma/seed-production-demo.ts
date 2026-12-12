import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { runProductionDemoSeed } from "../src/seed/productionDemoSeed.js";

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const summary = await runProductionDemoSeed(prisma, {
    nodeEnv: process.env.NODE_ENV,
    enabled: process.env.ENABLE_PRODUCTION_DEMO_SEED === "true",
    confirmation: process.env.CONFIRM_PRODUCTION_DEMO_SEED === "true",
    namespace: process.env.DEMO_DATA_NAMESPACE,
    password: process.env.PRODUCTION_DEMO_PASSWORD,
  });
  console.log("Production demo seed completed:", JSON.stringify(summary));
}

main()
  .catch(() => {
    // Never print environment values or Prisma connection details.
    console.error("Production demo seed failed; the transaction was rolled back.");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
