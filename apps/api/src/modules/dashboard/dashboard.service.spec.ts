import { MovementType, TransactionStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { DashboardService } from './dashboard.service';

const MINIMUM_STOCK_FIELD_REF = Symbol('product.fields.minimumStock');

describe('DashboardService', () => {
  let service: DashboardService;
  let prismaMock: {
    transaction: {
      aggregate: jest.Mock;
      findMany: jest.Mock;
    };
    product: {
      count: jest.Mock;
      findMany: jest.Mock;
      fields: {
        minimumStock: typeof MINIMUM_STOCK_FIELD_REF;
      };
    };
    stockMovement: {
      findMany: jest.Mock;
    };
    $queryRaw: jest.Mock;
  };

  beforeEach(() => {
    jest.useFakeTimers();
    prismaMock = {
      transaction: {
        aggregate: jest.fn(),
        findMany: jest.fn(),
      },
      product: {
        count: jest.fn(),
        findMany: jest.fn(),
        fields: {
          minimumStock: MINIMUM_STOCK_FIELD_REF,
        },
      },
      stockMovement: {
        findMany: jest.fn(),
      },
      $queryRaw: jest.fn(),
    };
    service = new DashboardService(prismaMock as unknown as PrismaService);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('returns complete dashboard summary using WIB day and 7-day boundaries', async () => {
    // 2026-12-05 11:00:00 WIB
    jest.setSystemTime(new Date('2026-12-05T04:00:00.000Z'));

    prismaMock.transaction.aggregate.mockResolvedValue({
      _sum: { totalAmount: 245000 },
      _count: { _all: 3 },
    });
    prismaMock.product.count
      .mockResolvedValueOnce(25) // activeProductCount
      .mockResolvedValueOnce(4) // lowStockCount
      .mockResolvedValueOnce(2); // outOfStockCount
    prismaMock.product.findMany.mockResolvedValue([
      {
        id: 'prod-out',
        code: 'BUS-001',
        name: 'Busi NGK Iridium',
        stockQuantity: 0,
        minimumStock: 5,
      },
      {
        id: 'prod-low',
        code: 'OLI-001',
        name: 'Oli Mesin Yamalube 1L',
        stockQuantity: 3,
        minimumStock: 5,
      },
    ]);
    prismaMock.$queryRaw.mockResolvedValue([
      {
        productId: 'prod-low',
        name: 'Oli Mesin Yamalube 1L',
        totalQuantity: BigInt(18),
      },
      {
        productId: 'prod-out',
        name: 'Busi NGK Iridium',
        totalQuantity: BigInt(9),
      },
    ]);
    prismaMock.transaction.findMany.mockResolvedValue([
      {
        transactionNumber: 'TRX-20261205-000012',
        totalAmount: 80000,
        status: TransactionStatus.SELESAI,
        transactionDate: new Date('2026-12-05T03:15:00.000Z'),
      },
      {
        transactionNumber: 'TRX-20261205-000011',
        totalAmount: 45000,
        status: TransactionStatus.DIBATALKAN,
        transactionDate: new Date('2026-12-05T02:00:00.000Z'),
      },
    ]);
    prismaMock.stockMovement.findMany.mockResolvedValue([
      {
        quantityChange: 10,
        createdAt: new Date('2026-12-05T02:30:00.000Z'),
        product: { name: 'Oli Mesin Yamalube 1L' },
      },
    ]);

    const summary = await service.getSummary();

    const expectedTodayStart = new Date('2026-12-04T17:00:00.000Z');
    const expectedTodayEnd = new Date('2026-12-05T16:59:59.999Z');
    const expectedSevenDaysStart = new Date('2026-11-28T17:00:00.000Z');

    expect(prismaMock.transaction.aggregate).toHaveBeenCalledWith({
      where: {
        status: TransactionStatus.SELESAI,
        transactionDate: { gte: expectedTodayStart, lte: expectedTodayEnd },
      },
      _sum: { totalAmount: true },
      _count: { _all: true },
    });

    expect(prismaMock.product.count).toHaveBeenNthCalledWith(1, {
      where: { isActive: true },
    });
    expect(prismaMock.product.count).toHaveBeenNthCalledWith(2, {
      where: {
        isActive: true,
        AND: [
          { stockQuantity: { gt: 0 } },
          { stockQuantity: { lte: MINIMUM_STOCK_FIELD_REF } },
        ],
      },
    });
    expect(prismaMock.product.count).toHaveBeenNthCalledWith(3, {
      where: { isActive: true, stockQuantity: 0 },
    });

    expect(prismaMock.product.findMany).toHaveBeenCalledWith({
      where: {
        isActive: true,
        stockQuantity: { lte: MINIMUM_STOCK_FIELD_REF },
      },
      select: {
        id: true,
        code: true,
        name: true,
        stockQuantity: true,
        minimumStock: true,
      },
      orderBy: [{ stockQuantity: 'asc' }, { name: 'asc' }],
      take: 10,
    });

    const rawCall = prismaMock.$queryRaw.mock.calls[0];
    const sqlStrings = rawCall[0] as TemplateStringsArray;
    const rawValues = rawCall.slice(1);
    expect(sqlStrings.join(' ')).toContain("t.status = 'SELESAI'");
    expect(rawValues).toEqual([expectedSevenDaysStart, expectedTodayEnd, 5]);

    expect(prismaMock.transaction.findMany).toHaveBeenCalledWith({
      orderBy: { transactionDate: 'desc' },
      take: 10,
      select: {
        transactionNumber: true,
        totalAmount: true,
        status: true,
        transactionDate: true,
      },
    });
    expect(prismaMock.stockMovement.findMany).toHaveBeenCalledWith({
      where: { movementType: MovementType.MASUK },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: {
        quantityChange: true,
        createdAt: true,
        product: { select: { name: true } },
      },
    });

    expect(summary).toEqual({
      todayRevenue: 245000,
      todayTransactionCount: 3,
      activeProductCount: 25,
      lowStockCount: 4,
      outOfStockCount: 2,
      lowStockItems: [
        {
          id: 'prod-out',
          code: 'BUS-001',
          name: 'Busi NGK Iridium',
          stockQuantity: 0,
          minimumStock: 5,
          stockStatus: 'HABIS',
        },
        {
          id: 'prod-low',
          code: 'OLI-001',
          name: 'Oli Mesin Yamalube 1L',
          stockQuantity: 3,
          minimumStock: 5,
          stockStatus: 'MENIPIS',
        },
      ],
      topProducts: [
        {
          productId: 'prod-low',
          name: 'Oli Mesin Yamalube 1L',
          totalQuantity: 18,
        },
        {
          productId: 'prod-out',
          name: 'Busi NGK Iridium',
          totalQuantity: 9,
        },
      ],
      recentActivities: [
        {
          type: 'TRANSACTION',
          label: `TRX-20261205-000012 - Rp${(80000).toLocaleString('id-ID')} (SELESAI)`,
          at: '2026-12-05T03:15:00.000Z',
        },
        {
          type: 'STOCK_IN',
          label: 'Barang masuk Oli Mesin Yamalube 1L (+10)',
          at: '2026-12-05T02:30:00.000Z',
        },
        {
          type: 'TRANSACTION',
          label: `TRX-20261205-000011 - Rp${(45000).toLocaleString('id-ID')} (DIBATALKAN)`,
          at: '2026-12-05T02:00:00.000Z',
        },
      ],
    });
  });

  it('computes WIB day rollover accurately after 17:00 UTC (next WIB calendar day)', async () => {
    // 2026-12-05T17:30:00.000Z = 2026-12-06 00:30:00 WIB
    jest.setSystemTime(new Date('2026-12-05T17:30:00.000Z'));

    prismaMock.transaction.aggregate.mockResolvedValue({
      _sum: { totalAmount: null },
      _count: { _all: 0 },
    });
    prismaMock.product.count.mockResolvedValue(0);
    prismaMock.product.findMany.mockResolvedValue([]);
    prismaMock.$queryRaw.mockResolvedValue([]);
    prismaMock.transaction.findMany.mockResolvedValue([]);
    prismaMock.stockMovement.findMany.mockResolvedValue([]);

    await service.getSummary();

    expect(prismaMock.transaction.aggregate).toHaveBeenCalledWith({
      where: {
        status: TransactionStatus.SELESAI,
        transactionDate: {
          gte: new Date('2026-12-05T17:00:00.000Z'), // 2026-12-06 00:00:00.000 WIB
          lte: new Date('2026-12-06T16:59:59.999Z'), // 2026-12-06 23:59:59.999 WIB
        },
      },
      _sum: { totalAmount: true },
      _count: { _all: true },
    });

    const rawValues = prismaMock.$queryRaw.mock.calls[0].slice(1);
    expect(rawValues).toEqual([
      new Date('2026-11-29T17:00:00.000Z'), // 2026-11-30 00:00:00.000 WIB (7 WIB days: Nov 30..Dec 6)
      new Date('2026-12-06T16:59:59.999Z'),
      5,
    ]);
  });

  it('returns zero defaults and empty arrays when there is no data yet', async () => {
    jest.setSystemTime(new Date('2026-12-05T04:00:00.000Z'));

    prismaMock.transaction.aggregate.mockResolvedValue({
      _sum: { totalAmount: null },
      _count: { _all: 0 },
    });
    prismaMock.product.count.mockResolvedValue(0);
    prismaMock.product.findMany.mockResolvedValue([]);
    prismaMock.$queryRaw.mockResolvedValue([]);
    prismaMock.transaction.findMany.mockResolvedValue([]);
    prismaMock.stockMovement.findMany.mockResolvedValue([]);

    const summary = await service.getSummary();

    expect(summary).toEqual({
      todayRevenue: 0,
      todayTransactionCount: 0,
      activeProductCount: 0,
      lowStockCount: 0,
      outOfStockCount: 0,
      lowStockItems: [],
      topProducts: [],
      recentActivities: [],
    });
  });

  it('merges transactions and stock-ins, sorts newest first, and caps recentActivities at 10', async () => {
    jest.setSystemTime(new Date('2026-12-05T05:00:00.000Z'));

    prismaMock.transaction.aggregate.mockResolvedValue({
      _sum: { totalAmount: 0 },
      _count: { _all: 0 },
    });
    prismaMock.product.count.mockResolvedValue(0);
    prismaMock.product.findMany.mockResolvedValue([]);
    prismaMock.$queryRaw.mockResolvedValue([]);

    // 7 transactions at odd minutes (13, 11, 9, 7, 5, 3, 1)
    prismaMock.transaction.findMany.mockResolvedValue(
      [13, 11, 9, 7, 5, 3, 1].map((min, idx) => ({
        transactionNumber: `TRX-20261205-00000${7 - idx}`,
        totalAmount: 10000 * (idx + 1),
        status: TransactionStatus.SELESAI,
        transactionDate: new Date(
          `2026-12-05T04:${String(min).padStart(2, '0')}:00.000Z`,
        ),
      })),
    );

    // 7 stock-ins at even minutes (14, 12, 10, 8, 6, 4, 2)
    prismaMock.stockMovement.findMany.mockResolvedValue(
      [14, 12, 10, 8, 6, 4, 2].map((min, idx) => ({
        quantityChange: idx + 1,
        createdAt: new Date(
          `2026-12-05T04:${String(min).padStart(2, '0')}:00.000Z`,
        ),
        product: { name: `Produk ${idx + 1}` },
      })),
    );

    const summary = await service.getSummary();

    expect(summary.recentActivities).toHaveLength(10);
    expect(summary.recentActivities.map((a) => a.at)).toEqual([
      '2026-12-05T04:14:00.000Z',
      '2026-12-05T04:13:00.000Z',
      '2026-12-05T04:12:00.000Z',
      '2026-12-05T04:11:00.000Z',
      '2026-12-05T04:10:00.000Z',
      '2026-12-05T04:09:00.000Z',
      '2026-12-05T04:08:00.000Z',
      '2026-12-05T04:07:00.000Z',
      '2026-12-05T04:06:00.000Z',
      '2026-12-05T04:05:00.000Z',
    ]);
    expect(summary.recentActivities[0].type).toBe('STOCK_IN');
    expect(summary.recentActivities[1].type).toBe('TRANSACTION');
  });
});

