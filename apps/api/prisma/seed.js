const { PrismaClient, Role, PaymentMethod, TransactionStatus, MovementType } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

const DEFAULT_CATEGORIES = [
  {
    name: 'Oli & Pelumas',
    description: 'Oli mesin (matic, bebek, sport) dan oli gardan',
  },
  {
    name: 'Cairan & Perawatan',
    description:
      'Minyak rem, air radiator (coolant), radiator cleaner, cairan anti bocor ban, penetran, dan lem paking',
  },
  {
    name: 'Pengereman',
    description:
      'Kampas rem depan & belakang (cakram/tromol), piringan cakram, selang rem, master rem, dan kaliper',
  },
  {
    name: 'Transmisi & Penggerak',
    description:
      'V-belt, roller CVT, kampas ganda, pulley (matic), rantai & gir set, serta kampas kopling (bebek/sport)',
  },
  {
    name: 'Kelistrikan & Pengapian',
    description:
      'Busi, aki/accu, bohlam lampu (depan, sein, rem), kiprok, spul, koil, CDI/ECU, dan klakson',
  },
  {
    name: 'Filter & Saringan',
    description: 'Filter udara (air filter) dan filter oli (oil filter)',
  },
  {
    name: 'Ban & Roda',
    description:
      'Ban luar (tubeless & tube type), ban dalam, pelek/velg, dan bos roda',
  },
  {
    name: 'Kaki-Kaki & Suspensi',
    description:
      'Shockbreaker depan & belakang, komstir, bearing/laher roda, garpu depan, dan swing arm',
  },
  {
    name: 'Mesin, Seal & Gasket',
    description:
      'Piston kit, blok silinder, klep, noken as, rantai keteng, oil seal, seal shock, seal water pump, dan O-ring',
  },
  {
    name: 'Kabel & Kontrol',
    description: 'Kabel gas, kabel kopling, kabel rem, dan kabel bodi utama',
  },
  {
    name: 'Mur, Baut & Fastener',
    description:
      'Mur, baut blok mesin & bodi, ring, dan perlengkapan pengikat universal',
  },
  {
    name: 'Bodi & Aksesoris',
    description:
      'Cover bodi, spakbor, spion, kulit & busa jok, karpet dek, dan mud flap',
  },
];

const DEFAULT_PRODUCTS = [
  {
    code: 'OLI-001',
    name: 'Oli Mesin MPX2 0.8L',
    categoryName: 'Oli & Pelumas',
    brand: 'AHM Oil',
    purchasePrice: 42000,
    sellingPrice: 55000,
    stockQuantity: 18,
    minimumStock: 5,
    unit: 'botol',
  },
  {
    code: 'OLI-002',
    name: 'Oli Gardan Matic 120ml',
    categoryName: 'Oli & Pelumas',
    brand: 'Yamalube',
    purchasePrice: 11000,
    sellingPrice: 18000,
    stockQuantity: 24,
    minimumStock: 6,
    unit: 'botol',
  },
  {
    code: 'REM-001',
    name: 'Kampas Rem Depan Vario',
    categoryName: 'Pengereman',
    brand: 'Nissin',
    purchasePrice: 38000,
    sellingPrice: 52000,
    stockQuantity: 3,
    minimumStock: 5,
    unit: 'set',
  },
  {
    code: 'REM-002',
    name: 'Kampas Rem Belakang Beat',
    categoryName: 'Pengereman',
    brand: 'Aspira',
    purchasePrice: 28000,
    sellingPrice: 40000,
    stockQuantity: 10,
    minimumStock: 4,
    unit: 'set',
  },
  {
    code: 'ELK-001',
    name: 'Busi NGK CPR9EA',
    categoryName: 'Kelistrikan & Pengapian',
    brand: 'NGK',
    purchasePrice: 18000,
    sellingPrice: 28000,
    stockQuantity: 0,
    minimumStock: 6,
    unit: 'pcs',
  },
  {
    code: 'ELK-002',
    name: 'Aki GTZ5S Kering',
    categoryName: 'Kelistrikan & Pengapian',
    brand: 'GS Astra',
    purchasePrice: 185000,
    sellingPrice: 235000,
    stockQuantity: 6,
    minimumStock: 2,
    unit: 'pcs',
  },
  {
    code: 'TRM-001',
    name: 'V-Belt Set Beat ESP',
    categoryName: 'Transmisi & Penggerak',
    brand: 'Federal Parts',
    purchasePrice: 95000,
    sellingPrice: 135000,
    stockQuantity: 4,
    minimumStock: 4,
    unit: 'set',
  },
  {
    code: 'FLT-001',
    name: 'Filter Udara Beat ESP',
    categoryName: 'Filter & Saringan',
    brand: 'Aspira',
    purchasePrice: 27000,
    sellingPrice: 42000,
    stockQuantity: 2,
    minimumStock: 5,
    unit: 'pcs',
  },
  {
    code: 'BAN-001',
    name: 'Ban Tubeless 90/90-14',
    categoryName: 'Ban & Roda',
    brand: 'FDR',
    purchasePrice: 175000,
    sellingPrice: 225000,
    stockQuantity: 7,
    minimumStock: 2,
    unit: 'pcs',
  },
  {
    code: 'CAI-001',
    name: 'Air Radiator Coolant 1L',
    categoryName: 'Cairan & Perawatan',
    brand: 'AHM Oil',
    purchasePrice: 16000,
    sellingPrice: 25000,
    stockQuantity: 15,
    minimumStock: 5,
    unit: 'botol',
  },
];

async function upsertUserAccount({ email, password, name, role }) {
  const normalizedEmail = email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true, email: true, role: true },
  });

  if (existing) {
    console.log(
      `Akun ${role} sudah ada, lewati pembuatan: ${existing.email} (role: ${existing.role})`,
    );
    return existing;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const created = await prisma.user.create({
    data: {
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
      role,
      isActive: true,
    },
    select: { id: true, name: true, email: true, role: true },
  });

  console.log(`Akun ${role} demo berhasil dibuat: ${created.email} (role: ${created.role})`);
  return created;
}

async function seedUsers() {
  const owner = await upsertUserAccount({
    email: process.env.SEED_OWNER_EMAIL || 'owner@bengkelku.id',
    password: process.env.SEED_OWNER_PASSWORD || 'Password123!',
    name: process.env.SEED_OWNER_NAME || 'Owner BengkelKu',
    role: Role.OWNER,
  });

  const kasir = await upsertUserAccount({
    email: process.env.SEED_KASIR_EMAIL || 'kasir@bengkelku.id',
    password: process.env.SEED_KASIR_PASSWORD || 'Password123!',
    name: process.env.SEED_KASIR_NAME || 'Kasir BengkelKu',
    role: Role.KASIR,
  });

  return { owner, kasir };
}

async function seedCategories() {
  const existing = await prisma.category.findMany({
    select: { id: true, name: true },
  });
  const existingNames = new Set(
    existing.map((c) => c.name.trim().toLowerCase()),
  );

  const toCreate = DEFAULT_CATEGORIES.filter(
    (c) => !existingNames.has(c.name.trim().toLowerCase()),
  );

  if (toCreate.length > 0) {
    await prisma.category.createMany({
      data: toCreate,
      skipDuplicates: true,
    });
    console.log(
      `Berhasil menambahkan ${toCreate.length} kategori baru: ${toCreate.map((c) => c.name).join(', ')}`,
    );
  } else {
    console.log(
      `Semua ${DEFAULT_CATEGORIES.length} kategori default sudah ada, lewati pembuatan.`,
    );
  }

  const allCategories = await prisma.category.findMany({
    select: { id: true, name: true },
  });
  return new Map(allCategories.map((c) => [c.name.trim().toLowerCase(), c.id]));
}

async function seedProductsAndStock(categoryMap, ownerId) {
  const existingProducts = await prisma.product.findMany({
    select: { id: true, code: true, name: true, sellingPrice: true, purchasePrice: true },
  });
  const existingByCode = new Map(
    existingProducts.map((p) => [p.code.trim().toLowerCase(), p]),
  );

  let createdCount = 0;
  for (const item of DEFAULT_PRODUCTS) {
    const codeKey = item.code.toLowerCase();
    if (existingByCode.has(codeKey)) {
      continue;
    }

    const categoryId = categoryMap.get(item.categoryName.toLowerCase());
    if (!categoryId) {
      continue;
    }

    const created = await prisma.product.create({
      data: {
        code: item.code,
        name: item.name,
        categoryId,
        brand: item.brand,
        purchasePrice: item.purchasePrice,
        sellingPrice: item.sellingPrice,
        stockQuantity: item.stockQuantity,
        minimumStock: item.minimumStock,
        unit: item.unit,
        isActive: true,
      },
      select: { id: true, code: true, name: true, sellingPrice: true, purchasePrice: true },
    });

    existingByCode.set(codeKey, created);
    createdCount += 1;

    if (item.stockQuantity > 0) {
      await prisma.stockMovement.create({
        data: {
          productId: created.id,
          userId: ownerId,
          movementType: MovementType.MASUK,
          quantityChange: item.stockQuantity,
          stockAfter: item.stockQuantity,
          unitCost: item.purchasePrice,
          referenceId: `seed-stock-${item.code}`,
          notes: 'Stok awal demo bengkel',
        },
      });
    }
  }

  if (createdCount > 0) {
    console.log(`Berhasil menambahkan ${createdCount} produk demo beserta riwayat stok awal.`);
  } else {
    console.log(`Semua ${DEFAULT_PRODUCTS.length} produk demo sudah ada, lewati pembuatan.`);
  }

  return existingByCode;
}

async function seedTransactions(productMap, kasirId, ownerId) {
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;

  const sampleTransactions = [
    {
      idempotencyKey: 'seed-trx-0001',
      transactionNumber: 'TRX-SEED-000001',
      userId: kasirId,
      transactionDate: new Date(now - 5 * dayMs),
      discount: 5000,
      paymentMethod: PaymentMethod.TUNAI,
      status: TransactionStatus.SELESAI,
      items: [
        { code: 'OLI-001', quantity: 2 },
        { code: 'OLI-002', quantity: 1 },
      ],
    },
    {
      idempotencyKey: 'seed-trx-0002',
      transactionNumber: 'TRX-SEED-000002',
      userId: kasirId,
      transactionDate: new Date(now - 4 * dayMs),
      discount: 0,
      paymentMethod: PaymentMethod.QRIS,
      status: TransactionStatus.SELESAI,
      items: [
        { code: 'REM-001', quantity: 1 },
        { code: 'REM-002', quantity: 1 },
      ],
    },
    {
      idempotencyKey: 'seed-trx-0003',
      transactionNumber: 'TRX-SEED-000003',
      userId: ownerId,
      transactionDate: new Date(now - 3 * dayMs),
      discount: 10000,
      paymentMethod: PaymentMethod.TRANSFER,
      status: TransactionStatus.SELESAI,
      items: [{ code: 'BAN-001', quantity: 1 }],
    },
    {
      idempotencyKey: 'seed-trx-0004',
      transactionNumber: 'TRX-SEED-000004',
      userId: kasirId,
      transactionDate: new Date(now - 2 * dayMs),
      discount: 0,
      paymentMethod: PaymentMethod.TUNAI,
      status: TransactionStatus.SELESAI,
      items: [
        { code: 'TRM-001', quantity: 1 },
        { code: 'FLT-001', quantity: 1 },
      ],
    },
    {
      idempotencyKey: 'seed-trx-0005',
      transactionNumber: 'TRX-SEED-000005',
      userId: kasirId,
      transactionDate: new Date(now - 1 * dayMs),
      discount: 0,
      paymentMethod: PaymentMethod.QRIS,
      status: TransactionStatus.SELESAI,
      items: [
        { code: 'OLI-001', quantity: 1 },
        { code: 'CAI-001', quantity: 2 },
      ],
    },
    {
      idempotencyKey: 'seed-trx-0006',
      transactionNumber: 'TRX-SEED-000006',
      userId: ownerId,
      transactionDate: new Date(now - 2 * 60 * 60 * 1000),
      discount: 0,
      paymentMethod: PaymentMethod.TRANSFER,
      status: TransactionStatus.SELESAI,
      items: [{ code: 'ELK-002', quantity: 1 }],
    },
  ];

  const existingTrx = await prisma.transaction.findMany({
    where: {
      idempotencyKey: {
        in: sampleTransactions.map((t) => t.idempotencyKey),
      },
    },
    select: { idempotencyKey: true },
  });
  const existingKeys = new Set(existingTrx.map((t) => t.idempotencyKey));

  let createdCount = 0;
  for (const trx of sampleTransactions) {
    if (existingKeys.has(trx.idempotencyKey)) {
      continue;
    }

    const lineItems = [];
    for (const item of trx.items) {
      const product = productMap.get(item.code.toLowerCase());
      if (!product) continue;
      lineItems.push({
        productId: product.id,
        itemName: product.name,
        quantity: item.quantity,
        unitPrice: product.sellingPrice,
        subtotal: product.sellingPrice * item.quantity,
      });
    }

    if (lineItems.length === 0) continue;

    const subtotal = lineItems.reduce((sum, li) => sum + li.subtotal, 0);
    const discount = Math.min(trx.discount, subtotal);
    const totalAmount = subtotal - discount;

    await prisma.transaction.create({
      data: {
        transactionNumber: trx.transactionNumber,
        idempotencyKey: trx.idempotencyKey,
        userId: trx.userId,
        transactionDate: trx.transactionDate,
        subtotal,
        discount,
        totalAmount,
        paymentMethod: trx.paymentMethod,
        status: trx.status,
        items: {
          create: lineItems,
        },
      },
    });
    createdCount += 1;
  }

  if (createdCount > 0) {
    console.log(`Berhasil menambahkan ${createdCount} transaksi demo.`);
  } else {
    console.log('Semua transaksi demo sudah ada, lewati pembuatan.');
  }
}

async function main() {
  const { owner, kasir } = await seedUsers();
  const categoryMap = await seedCategories();
  const productMap = await seedProductsAndStock(categoryMap, owner.id);
  await seedTransactions(productMap, kasir.id, owner.id);
}

main()
  .catch((error) => {
    console.error('Gagal menjalankan seed database:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

