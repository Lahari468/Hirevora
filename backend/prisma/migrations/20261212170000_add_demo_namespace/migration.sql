-- Nullable namespace markers keep existing production records outside demo scopes.
ALTER TABLE "User" ADD COLUMN "demoNamespace" TEXT;
ALTER TABLE "Company" ADD COLUMN "demoNamespace" TEXT;
ALTER TABLE "Job" ADD COLUMN "demoNamespace" TEXT;
ALTER TABLE "Application" ADD COLUMN "demoNamespace" TEXT;

CREATE INDEX "User_demoNamespace_idx" ON "User"("demoNamespace");
CREATE INDEX "Company_demoNamespace_idx" ON "Company"("demoNamespace");
CREATE INDEX "Job_demoNamespace_idx" ON "Job"("demoNamespace");
CREATE INDEX "Application_demoNamespace_idx" ON "Application"("demoNamespace");
