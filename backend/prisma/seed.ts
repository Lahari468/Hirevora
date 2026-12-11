import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { runDemoSeed } from "../src/seed/demoSeed.js";

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const summary = await runDemoSeed(prisma, {
    nodeEnv: process.env.NODE_ENV,
    enableDemoSeed: process.env.ENABLE_DEMO_SEED === "true",
    enableDemoAdmin: process.env.ENABLE_DEMO_ADMIN === "true",
    demoPassword: process.env.DEMO_SEED_PASSWORD,
    generateEmbeddings: process.env.GENERATE_DEMO_EMBEDDINGS === "true",
  });

  console.log("Demo seed completed:", JSON.stringify(summary));
}

main()
  .catch((err: unknown) => {
    console.error("Demo seed failed:", err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
