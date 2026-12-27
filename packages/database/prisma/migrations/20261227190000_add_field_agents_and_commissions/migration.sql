-- Watu-style Organization & Field Agents + Commission Ledger

DO $$ BEGIN
  CREATE TYPE "FieldAgentType" AS ENUM ('FIELD_OFFICER', 'DEALER_SHOP', 'SALES_REP', 'RECOVERY_AGENT');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "FieldAgentStatus" AS ENUM ('ACTIVE', 'PENDING_KYC', 'SUSPENDED', 'TERMINATED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "CommissionType" AS ENUM ('FIXED', 'PERCENTAGE');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "CommissionStatus" AS ENUM ('PENDING', 'APPROVED', 'PAID', 'CLAWBACK');
EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS "FieldAgent" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "branchId" TEXT,
  "employeeId" TEXT,
  "agentCode" TEXT NOT NULL,
  "agentType" "FieldAgentType" NOT NULL DEFAULT 'FIELD_OFFICER',
  "status" "FieldAgentStatus" NOT NULL DEFAULT 'ACTIVE',
  "firstName" TEXT NOT NULL,
  "lastName" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "email" TEXT,
  "nationalId" TEXT,
  "shopName" TEXT,
  "territory" TEXT,
  "commissionType" "CommissionType" NOT NULL DEFAULT 'FIXED',
  "commissionRate" DECIMAL(14,2) NOT NULL DEFAULT 15000,
  "monthlyTargetUnits" INTEGER NOT NULL DEFAULT 15,
  "payoutPhone" TEXT,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FieldAgent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AgentCommission" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "fieldAgentId" TEXT NOT NULL,
  "financingAgreementId" TEXT,
  "rentalAgreementId" TEXT,
  "deviceId" TEXT,
  "entryType" TEXT NOT NULL DEFAULT 'SALE',
  "dealAmountTZS" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "commissionAmountTZS" DECIMAL(14,2) NOT NULL,
  "status" "CommissionStatus" NOT NULL DEFAULT 'PENDING',
  "paymentReference" TEXT,
  "approvedBy" TEXT,
  "approvedAt" TIMESTAMP(3),
  "paidAt" TIMESTAMP(3),
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AgentCommission_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "fieldAgentId" TEXT;
ALTER TABLE "FinancingAgreement" ADD COLUMN IF NOT EXISTS "fieldAgentId" TEXT;
ALTER TABLE "RentalAgreement" ADD COLUMN IF NOT EXISTS "fieldAgentId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "FieldAgent_employeeId_key" ON "FieldAgent"("employeeId");
CREATE UNIQUE INDEX IF NOT EXISTS "FieldAgent_businessId_agentCode_key" ON "FieldAgent"("businessId", "agentCode");
CREATE INDEX IF NOT EXISTS "FieldAgent_businessId_status_idx" ON "FieldAgent"("businessId", "status");
CREATE INDEX IF NOT EXISTS "FieldAgent_businessId_agentType_idx" ON "FieldAgent"("businessId", "agentType");
CREATE INDEX IF NOT EXISTS "FieldAgent_branchId_idx" ON "FieldAgent"("branchId");

CREATE INDEX IF NOT EXISTS "AgentCommission_businessId_status_idx" ON "AgentCommission"("businessId", "status");
CREATE INDEX IF NOT EXISTS "AgentCommission_fieldAgentId_createdAt_idx" ON "AgentCommission"("fieldAgentId", "createdAt");

DO $$ BEGIN
  ALTER TABLE "FieldAgent" ADD CONSTRAINT "FieldAgent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "FieldAgent" ADD CONSTRAINT "FieldAgent_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "FieldAgent" ADD CONSTRAINT "FieldAgent_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "AgentCommission" ADD CONSTRAINT "AgentCommission_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "AgentCommission" ADD CONSTRAINT "AgentCommission_fieldAgentId_fkey" FOREIGN KEY ("fieldAgentId") REFERENCES "FieldAgent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "Customer" ADD CONSTRAINT "Customer_fieldAgentId_fkey" FOREIGN KEY ("fieldAgentId") REFERENCES "FieldAgent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "FinancingAgreement" ADD CONSTRAINT "FinancingAgreement_fieldAgentId_fkey" FOREIGN KEY ("fieldAgentId") REFERENCES "FieldAgent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "RentalAgreement" ADD CONSTRAINT "RentalAgreement_fieldAgentId_fkey" FOREIGN KEY ("fieldAgentId") REFERENCES "FieldAgent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
