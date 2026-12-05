import {
  Category,
  DashboardSummary,
  MovementType,
  PaymentMethod,
  Product,
  Role,
  StockMovement,
  Transaction,
  TransactionStatus,
  User,
} from '@bengkelku/shared';

export interface MockCredentialAccount {
  user: User;
  password: string;
  token: string;
}

export const MOCK_ACCOUNTS: MockCredentialAccount[] = [
  {
    user: {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Bagas (Owner)',
      email: 'owner@bengkelku.id',
      role: Role.OWNER,
      isActive: true,
      createdAt: '2026-11-21T08:00:00.000Z',
    },
    password: 'password123',
    token: 'mock-jwt-owner-bengkelku',
  },
  {
    user: {
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Budi (Kasir)',
      email: 'kasir@bengkelku.id',
      role: Role.KASIR,
      isActive: true,
      createdAt: '2026-11-21T08:05:00.000Z',
    },
    password: 'password123',
    token: 'mock-jwt-kasir-bengkelku',
  },
];

export const MOCK_CATEGORIES: Category[] = [
  { id: 'cat-1', name: 'Oli & Pelumas', description: 'Oli mesin dan gardan' },
  { id: 'cat-2', name: 'Rem', description: 'Kampas dan minyak rem' },
  { id: 'cat-3', name: 'Ban', description: 'Ban dalam dan tubeless' },
  { id: 'cat-4', name: 'Kelistrikan', description: 'Busi, aki, dan lampu' },
  { id: 'cat-5', name: 'Filter', description: 'Filter oli dan udara' },
];

export const MOCK_PRODUCTS: Product[] = [
  {
    id: 'prod-1',
    code: 'OLI-001',
    name: 'Oli Mesin MPX2 0.8L',
    categoryId: 'cat-1',
    category: { id: 'cat-1', name: 'Oli & Pelumas' },
    brand: 'AHM',
    purchasePrice: 42000,
    sellingPrice: 55000,
    stockQuantity: 18,
    minimumStock: 5,
    unit: 'botol',
    isActive: true,
    stockStatus: 'TERSEDIA',
    createdAt: '2026-11-21T09:00:00.000Z',
    updatedAt: '2026-11-29T10:00:00.000Z',
  },
  {
    id: 'prod-2',
    code: 'REM-001',
    name: 'Kampas Rem Depan Vario',
    categoryId: 'cat-2',
    category: { id: 'cat-2', name: 'Rem' },
    brand: 'Honda Genuine',
    purchasePrice: 38000,
    sellingPrice: 50000,
    stockQuantity: 3,
    minimumStock: 5,
    unit: 'set',
    isActive: true,
    stockStatus: 'MENIPIS',
    createdAt: '2026-11-21T09:10:00.000Z',
    updatedAt: '2026-11-29T10:00:00.000Z',
  },
  {
    id: 'prod-3',
    code: 'ELK-001',
    name: 'Busi NGK CPR9EA',
    categoryId: 'cat-4',
    category: { id: 'cat-4', name: 'Kelistrikan' },
    brand: 'NGK',
    purchasePrice: 18000,
    sellingPrice: 28000,
    stockQuantity: 0,
    minimumStock: 6,
    unit: 'pcs',
    isActive: true,
    stockStatus: 'HABIS',
    createdAt: '2026-11-21T09:20:00.000Z',
    updatedAt: '2026-11-29T10:00:00.000Z',
  },
  {
    id: 'prod-4',
    code: 'BAN-001',
    name: 'Ban Tubeless 90/90-14',
    categoryId: 'cat-3',
    category: { id: 'cat-3', name: 'Ban' },
    brand: 'FDR',
    purchasePrice: 175000,
    sellingPrice: 225000,
    stockQuantity: 6,
    minimumStock: 2,
    unit: 'pcs',
    isActive: true,
    stockStatus: 'TERSEDIA',
    createdAt: '2026-11-21T09:30:00.000Z',
    updatedAt: '2026-11-29T10:00:00.000Z',
  },
  {
    id: 'prod-5',
    code: 'FLT-001',
    name: 'Filter Udara Beat ESP',
    categoryId: 'cat-5',
    category: { id: 'cat-5', name: 'Filter' },
    brand: 'Aspira',
    purchasePrice: 27000,
    sellingPrice: 40000,
    stockQuantity: 2,
    minimumStock: 4,
    unit: 'pcs',
    isActive: true,
    stockStatus: 'MENIPIS',
    createdAt: '2026-11-21T09:40:00.000Z',
    updatedAt: '2026-11-29T10:00:00.000Z',
  },
];

export const MOCK_STOCK_MOVEMENTS: StockMovement[] = [
  {
    id: 'mov-1',
    productId: 'prod-1',
    product: { id: 'prod-1', code: 'OLI-001', name: 'Oli Mesin MPX2 0.8L', unit: 'botol' },
    userId: '11111111-1111-4111-8111-111111111111',
    user: { id: '11111111-1111-4111-8111-111111111111', name: 'Bagas (Owner)' },
    movementType: MovementType.MASUK,
    quantityChange: 20,
    stockAfter: 20,
    unitCost: 42000,
    referenceId: null,
    notes: 'Stok awal gudang',
    createdAt: '2026-11-29T02:00:00.000Z',
  },
  {
    id: 'mov-2',
    productId: 'prod-1',
    product: { id: 'prod-1', code: 'OLI-001', name: 'Oli Mesin MPX2 0.8L', unit: 'botol' },
    userId: '22222222-2222-4222-8222-222222222222',
    user: { id: '22222222-2222-4222-8222-222222222222', name: 'Budi (Kasir)' },
    movementType: MovementType.JUAL,
    quantityChange: -2,
    stockAfter: 18,
    unitCost: null,
    referenceId: 'trx-1',
    notes: null,
    createdAt: '2026-11-30T04:15:00.000Z',
  },
];

export const MOCK_TRANSACTIONS: Transaction[] = [
  {
    id: 'trx-1',
    transactionNumber: 'TRX-20261130-000001',
    transactionDate: '2026-11-30T04:15:00.000Z',
    status: TransactionStatus.SELESAI,
    subtotal: 110000,
    discount: 5000,
    totalAmount: 105000,
    paymentMethod: PaymentMethod.TUNAI,
    cancelReason: null,
    cancelledBy: null,
    cancelledAt: null,
    items: [
      {
        productId: 'prod-1',
        itemName: 'Oli Mesin MPX2 0.8L',
        quantity: 2,
        unitPrice: 55000,
        subtotal: 110000,
      },
    ],
    createdBy: { id: '22222222-2222-4222-8222-222222222222', name: 'Budi (Kasir)' },
  },
];

export const MOCK_DASHBOARD: DashboardSummary = {
  todayRevenue: 105000,
  todayTransactionCount: 1,
  activeProductCount: 5,
  lowStockCount: 2,
  outOfStockCount: 1,
  lowStockItems: [
    { id: 'prod-3', code: 'ELK-001', name: 'Busi NGK CPR9EA', stockQuantity: 0, minimumStock: 6 },
    { id: 'prod-5', code: 'FLT-001', name: 'Filter Udara Beat ESP', stockQuantity: 2, minimumStock: 4 },
    { id: 'prod-2', code: 'REM-001', name: 'Kampas Rem Depan Vario', stockQuantity: 3, minimumStock: 5 },
  ],
  topProducts: [
    { productId: 'prod-1', name: 'Oli Mesin MPX2 0.8L', totalQuantity: 2 },
  ],
  recentActivities: [
    { type: 'TRANSACTION', label: 'TRX-20261130-000001 - Rp105.000 (SELESAI)', at: '2026-11-30T04:15:00.000Z' },
    { type: 'STOCK_IN', label: 'Barang masuk Oli Mesin MPX2 0.8L (+20)', at: '2026-11-29T02:00:00.000Z' },
  ],
};

export function delayMock(ms = 350): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

