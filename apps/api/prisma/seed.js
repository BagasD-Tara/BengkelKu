const { PrismaClient, Role } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function main() {
  const email = (process.env.SEED_OWNER_EMAIL || 'owner@bengkelku.id')
    .trim()
    .toLowerCase();
  const password = process.env.SEED_OWNER_PASSWORD || 'Password123!';
  const name = (process.env.SEED_OWNER_NAME || 'Owner BengkelKu').trim();

  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, role: true },
  });

  if (existing) {
    console.log(
      `Akun Owner sudah ada, lewati pembuatan: ${existing.email} (role: ${existing.role})`,
    );
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);

  const owner = await prisma.user.create({
    data: {
      name,
      email,
      passwordHash,
      role: Role.OWNER,
      isActive: true,
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
    },
  });

  console.log(`Akun Owner dummy berhasil dibuat: ${owner.email} (role: ${owner.role})`);
}

main()
  .catch((error) => {
    console.error('Gagal menjalankan seed database:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

