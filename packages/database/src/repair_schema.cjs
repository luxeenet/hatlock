const { PrismaClient } = require('@prisma/client');

const dbUrl = process.env.DATABASE_URL || 'postgresql://hatlock:hatlock_dev_pass_2026@localhost:5432/hatlock_db?schema=public';

const prisma = new PrismaClient({
  datasources: { db: { url: dbUrl } }
});

async function repair() {
  console.log('[HatLock] Connecting to database to repair schema...');
  try {
    await prisma.$connect();
    console.log('[HatLock] Connected. Verifying Device table...');

    const tableCheck = await prisma.$queryRawUnsafe(`
      SELECT EXISTS (
        SELECT 1 FROM information_schema.tables 
        WHERE table_schema = 'public' AND table_name = 'Device'
      ) as exists;
    `);

    if (!tableCheck || !tableCheck[0]?.exists) {
      console.log('[HatLock] Device table does not exist. Please run initial migration first.');
      return;
    }

    console.log('[HatLock] Ensuring DeviceOS enum values...');
    await prisma.$executeRawUnsafe(`DO $$ BEGIN ALTER TYPE "DeviceOS" ADD VALUE IF NOT EXISTS 'ANDROID'; EXCEPTION WHEN others THEN null; END $$;`);
    await prisma.$executeRawUnsafe(`DO $$ BEGIN ALTER TYPE "DeviceOS" ADD VALUE IF NOT EXISTS 'IOS'; EXCEPTION WHEN others THEN null; END $$;`);
    await prisma.$executeRawUnsafe(`DO $$ BEGIN ALTER TYPE "DeviceOS" ADD VALUE IF NOT EXISTS 'MACOS'; EXCEPTION WHEN others THEN null; END $$;`);
    await prisma.$executeRawUnsafe(`DO $$ BEGIN ALTER TYPE "DeviceOS" ADD VALUE IF NOT EXISTS 'IPADOS'; EXCEPTION WHEN others THEN null; END $$;`);

    console.log('[HatLock] Ensuring DeviceType enum...');
    await prisma.$executeRawUnsafe(`DO $$ BEGIN CREATE TYPE "DeviceType" AS ENUM ('LAPTOP', 'DESKTOP', 'SMARTPHONE', 'TABLET', 'OTHER'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);

    console.log('[HatLock] Ensuring Device table columns (deviceType, complianceStatus, etc.)...');
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "Device" 
        ADD COLUMN IF NOT EXISTS "complianceStatus" TEXT NOT NULL DEFAULT 'COMPLIANT',
        ADD COLUMN IF NOT EXISTS "confidenceScore" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
        ADD COLUMN IF NOT EXISTS "deviceType" "DeviceType" NOT NULL DEFAULT 'LAPTOP',
        ADD COLUMN IF NOT EXISTS "enrollmentType" TEXT,
        ADD COLUMN IF NOT EXISTS "platform" TEXT,
        ADD COLUMN IF NOT EXISTS "tamperAlerts" JSONB;
    `);

    console.log('[HatLock] Ensuring DeviceIdentity table columns...');
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "DeviceIdentity" 
        ADD COLUMN IF NOT EXISTS "androidId" TEXT,
        ADD COLUMN IF NOT EXISTS "appleUDID" TEXT,
        ADD COLUMN IF NOT EXISTS "encryptionStatus" TEXT,
        ADD COLUMN IF NOT EXISTS "imei1" TEXT,
        ADD COLUMN IF NOT EXISTS "imei2" TEXT,
        ADD COLUMN IF NOT EXISTS "playIntegrityVerdict" TEXT,
        ADD COLUMN IF NOT EXISTS "screenLockEnabled" BOOLEAN;
    `);

    console.log('[HatLock] Ensuring PaymentProviderConfig and PayoutRecord tables...');
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "PaymentProviderConfig" (
        "id" TEXT NOT NULL,
        "businessId" TEXT NOT NULL,
        "provider" TEXT NOT NULL,
        "isEnabled" BOOLEAN NOT NULL DEFAULT true,
        "isTestMode" BOOLEAN NOT NULL DEFAULT true,
        "apiKey" TEXT,
        "apiSecret" TEXT,
        "webhookSecret" TEXT,
        "metadata" JSONB,
        "lastTestedAt" TIMESTAMP(3),
        "lastTestStatus" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "PaymentProviderConfig_pkey" PRIMARY KEY ("id")
      );
    `);

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "PayoutRecord" (
        "id" TEXT NOT NULL,
        "businessId" TEXT NOT NULL,
        "provider" TEXT NOT NULL,
        "amountTZS" DECIMAL(14,2) NOT NULL,
        "recipientPhone" TEXT NOT NULL,
        "recipientName" TEXT,
        "status" TEXT NOT NULL DEFAULT 'PENDING',
        "approvedBy" TEXT,
        "providerReference" TEXT,
        "idempotencyKey" TEXT NOT NULL,
        "notes" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "PayoutRecord_pkey" PRIMARY KEY ("id")
      );
    `);

    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "PaymentProviderConfig_businessId_idx" ON "PaymentProviderConfig"("businessId");`);
    await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "PaymentProviderConfig_businessId_provider_key" ON "PaymentProviderConfig"("businessId", "provider");`);
    await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "PayoutRecord_idempotencyKey_key" ON "PayoutRecord"("idempotencyKey");`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "PayoutRecord_businessId_idx" ON "PayoutRecord"("businessId");`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "PayoutRecord_provider_idx" ON "PayoutRecord"("provider");`);

    await prisma.$executeRawUnsafe(`
      DO $$ BEGIN
        ALTER TABLE "PaymentProviderConfig" ADD CONSTRAINT "PaymentProviderConfig_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
      EXCEPTION WHEN duplicate_object THEN null; END $$;
    `);

    await prisma.$executeRawUnsafe(`
      DO $$ BEGIN
        ALTER TABLE "PayoutRecord" ADD CONSTRAINT "PayoutRecord_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
      EXCEPTION WHEN duplicate_object THEN null; END $$;
    `);

    console.log('[HatLock] Ensuring FieldAgent & AgentCommission tables...');
    await prisma.$executeRawUnsafe(`DO $$ BEGIN CREATE TYPE "FieldAgentType" AS ENUM ('FIELD_OFFICER', 'DEALER_SHOP', 'SALES_REP', 'RECOVERY_AGENT'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await prisma.$executeRawUnsafe(`DO $$ BEGIN CREATE TYPE "FieldAgentStatus" AS ENUM ('ACTIVE', 'PENDING_KYC', 'SUSPENDED', 'TERMINATED'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await prisma.$executeRawUnsafe(`DO $$ BEGIN CREATE TYPE "CommissionType" AS ENUM ('FIXED', 'PERCENTAGE'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await prisma.$executeRawUnsafe(`DO $$ BEGIN CREATE TYPE "CommissionStatus" AS ENUM ('PENDING', 'APPROVED', 'PAID', 'CLAWBACK'); EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await prisma.$executeRawUnsafe(`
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
    `);
    await prisma.$executeRawUnsafe(`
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
    `);
    await prisma.$executeRawUnsafe(`ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "fieldAgentId" TEXT;`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "FinancingAgreement" ADD COLUMN IF NOT EXISTS "fieldAgentId" TEXT;`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "RentalAgreement" ADD COLUMN IF NOT EXISTS "fieldAgentId" TEXT;`);
    await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "FieldAgent_employeeId_key" ON "FieldAgent"("employeeId");`);
    await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "FieldAgent_businessId_agentCode_key" ON "FieldAgent"("businessId", "agentCode");`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "FieldAgent_businessId_status_idx" ON "FieldAgent"("businessId", "status");`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "FieldAgent_businessId_agentType_idx" ON "FieldAgent"("businessId", "agentType");`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "FieldAgent_branchId_idx" ON "FieldAgent"("branchId");`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "AgentCommission_businessId_status_idx" ON "AgentCommission"("businessId", "status");`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "AgentCommission_fieldAgentId_createdAt_idx" ON "AgentCommission"("fieldAgentId", "createdAt");`);
    await prisma.$executeRawUnsafe(`DO $$ BEGIN ALTER TABLE "FieldAgent" ADD CONSTRAINT "FieldAgent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await prisma.$executeRawUnsafe(`DO $$ BEGIN ALTER TABLE "FieldAgent" ADD CONSTRAINT "FieldAgent_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await prisma.$executeRawUnsafe(`DO $$ BEGIN ALTER TABLE "FieldAgent" ADD CONSTRAINT "FieldAgent_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await prisma.$executeRawUnsafe(`DO $$ BEGIN ALTER TABLE "AgentCommission" ADD CONSTRAINT "AgentCommission_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await prisma.$executeRawUnsafe(`DO $$ BEGIN ALTER TABLE "AgentCommission" ADD CONSTRAINT "AgentCommission_fieldAgentId_fkey" FOREIGN KEY ("fieldAgentId") REFERENCES "FieldAgent"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await prisma.$executeRawUnsafe(`DO $$ BEGIN ALTER TABLE "Customer" ADD CONSTRAINT "Customer_fieldAgentId_fkey" FOREIGN KEY ("fieldAgentId") REFERENCES "FieldAgent"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await prisma.$executeRawUnsafe(`DO $$ BEGIN ALTER TABLE "FinancingAgreement" ADD CONSTRAINT "FinancingAgreement_fieldAgentId_fkey" FOREIGN KEY ("fieldAgentId") REFERENCES "FieldAgent"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;`);
    await prisma.$executeRawUnsafe(`DO $$ BEGIN ALTER TABLE "RentalAgreement" ADD CONSTRAINT "RentalAgreement_fieldAgentId_fkey" FOREIGN KEY ("fieldAgentId") REFERENCES "FieldAgent"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN null; END $$;`);

    console.log('[HatLock] Schema repair complete! All columns including Device.deviceType are verified.');
  } catch (err) {
    console.error('[HatLock] Error repairing schema:', err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

repair();

