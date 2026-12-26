// Idempotent Production Super Admin & Primary Business Bootstrapper
// Uses only runtime dependencies (@prisma/client, bcryptjs) — zero tsx/devDep requirement
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function bootstrap() {
  try {
    await prisma.$connect();

    const existingAdmin = await prisma.user.findFirst({
      where: { role: 'SUPER_ADMIN' },
      select: { id: true, email: true }
    });

    if (existingAdmin) {
      console.log(`[HatLock] Super admin already initialized (${existingAdmin.email}). Skipping bootstrap.`);
      return;
    }

    const adminEmail = (process.env.SUPER_ADMIN_EMAIL || 'admin@luxeenet.com').trim().toLowerCase();
    const adminPassword = process.env.INITIAL_ADMIN_PASSWORD || crypto.randomBytes(12).toString('base64url');
    const passwordHash = await bcrypt.hash(adminPassword, 12);

    const business = await prisma.business.findFirst({
      orderBy: { createdAt: 'asc' }
    }) || await prisma.business.create({
      data: {
        name: 'Luxeenet Enterprise',
        registrationNumber: 'DAR-TECH-2026-TZ',
        email: adminEmail,
        phone: '+255700000000',
        address: 'Samora Avenue',
        city: 'Dar es Salaam',
        country: 'Tanzania',
        status: 'ACTIVE'
      }
    });

    const branch = await prisma.branch.findFirst({
      where: { businessId: business.id },
      orderBy: { createdAt: 'asc' }
    }) || await prisma.branch.create({
      data: {
        businessId: business.id,
        name: 'Main Headquarters',
        code: 'HQ-001',
        address: 'Samora Avenue, Dar es Salaam',
        phone: '+255700000000',
        isActive: true
      }
    });

    const adminUser = await prisma.user.upsert({
      where: { email: adminEmail },
      update: {},
      create: {
        email: adminEmail,
        phone: '+255700000000',
        passwordHash,
        role: 'SUPER_ADMIN',
        isActive: true,
        emailVerified: true
      }
    });

    await prisma.employee.upsert({
      where: { userId: adminUser.id },
      update: { businessId: business.id, branchId: branch.id },
      create: {
        userId: adminUser.id,
        businessId: business.id,
        branchId: branch.id,
        firstName: 'System',
        lastName: 'Administrator',
        position: 'Platform Director'
      }
    });

    console.log('');
    console.log('=====================================================');
    console.log(' [HatLock] Initial Super Admin Account Created');
    console.log(`   Email:    ${adminEmail}`);
    console.log(`   Password: ${adminPassword}`);
    console.log('   (Save this password and change it after first login)');
    console.log('=====================================================');
    console.log('');
  } finally {
    await prisma.$disconnect();
  }
}

bootstrap().catch((err) => {
  console.error('[HatLock] Bootstrap error:', err);
  process.exit(1);
});
