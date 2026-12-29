import { TransactionStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { DashboardService } from './dashboard.service';

describe('DashboardService', () => {
  let service: DashboardService;
  let prismaMock: {
    $queryRaw: jest.Mock;
  };

  beforeEach(() => {
    jest.useFakeTimers();
    prismaMock = {
      $queryRaw: jest.fn(),
    };
    service = new DashboardService(prismaMock as unknown as PrismaService);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('returns complete dashboard summary using single CTE query with WIB day and 7-day boundaries', async () => {
    // 2026-12-05 11:00:00 WIB
    jest.setSystemTime(new Date('2026-12-05T04:00:00.000Z'));

    prismaMock.$queryRaw.mockResolvedValue([
      {
        todayRevenue: BigInt(245000),
        todayTransactionCount: BigInt(3),
        activeProductCount: BigInt(25),
        lowStockCount: BigInt(4),
        outOfStockCount: BigInt(2),
        lowStockItems: [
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
        recentTransactions: [
          {
            transactionNumber: 'TRX-20261205-000012',
            totalAmount: 80000,
            status: TransactionStatus.SELESAI,
            at: '2026-12-05T03:15:00.000Z',
          },
          {
            transactionNumber: 'TRX-20261205-000011',
            totalAmount: 45000,
            status: TransactionStatus.DIBATALKAN,
            at: '2026-12-05T02:00:00.000Z',
          },
        ],
        recentStockIns: [
          {
            quantityChange: 10,
            at: '2026-12-05T02:30:00.000Z',
            productName: 'Oli Mesin Yamalube 1L',
          },
        ],
      },
    ]);

    const summary = await service.getSummary();

    const expectedTodayStart = new Date('2026-12-04T17:00:00.000Z');
    const expectedTodayEnd = new Date('2026-12-05T16:59:59.999Z');
    const expectedSevenDaysStart = new Date('2026-11-28T17:00:00.000Z');

    expect(prismaMock.$queryRaw).toHaveBeenCalledTimes(1);
    const rawCall = prismaMock.$queryRaw.mock.calls[0];
    const sqlStrings = rawCall[0] as TemplateStringsArray;
    const rawValues = rawCall.slice(1);
    const sql = sqlStrings.join(' ');
    expect(sql).toContain("status = 'SELESAI'");
    expect(sql).toContain("t.status = 'SELESAI'");
    expect(sql).toContain("sm.movement_type = 'MASUK'");
    expect(rawValues).toEqual([
      expectedTodayStart,
      expectedTodayEnd,
      10,
      expectedSevenDaysStart,
      expectedTodayEnd,
      5,
      10,
      10,
    ]);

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

    prismaMock.$queryRaw.mockResolvedValue([
      {
        todayRevenue: BigInt(0),
        todayTransactionCount: BigInt(0),
        activeProductCount: BigInt(0),
        lowStockCount: BigInt(0),
        outOfStockCount: BigInt(0),
        lowStockItems: [],
        topProducts: [],
        recentTransactions: [],
        recentStockIns: [],
      },
    ]);

    await service.getSummary();

    const rawValues = prismaMock.$queryRaw.mock.calls[0].slice(1);
    expect(rawValues).toEqual([
      new Date('2026-12-05T17:00:00.000Z'), // 2026-12-06 00:00:00.000 WIB
      new Date('2026-12-06T16:59:59.999Z'), // 2026-12-06 23:59:59.999 WIB
      10,
      new Date('2026-11-29T17:00:00.000Z'), // 2026-11-30 00:00:00.000 WIB (7 WIB days: Nov 30..Dec 6)
      new Date('2026-12-06T16:59:59.999Z'),
      5,
      10,
      10,
    ]);
  });

  it('returns zero defaults and empty arrays when there is no data yet', async () => {
    jest.setSystemTime(new Date('2026-12-05T04:00:00.000Z'));

    prismaMock.$queryRaw.mockResolvedValue([]);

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

    prismaMock.$queryRaw.mockResolvedValue([
      {
        todayRevenue: BigInt(0),
        todayTransactionCount: BigInt(0),
        activeProductCount: BigInt(0),
        lowStockCount: BigInt(0),
        outOfStockCount: BigInt(0),
        lowStockItems: [],
        topProducts: [],
        recentTransactions: [13, 11, 9, 7, 5, 3, 1].map((min, idx) => ({
          transactionNumber: `TRX-20261205-00000${7 - idx}`,
          totalAmount: 10000 * (idx + 1),
          status: TransactionStatus.SELESAI,
          at: `2026-12-05T04:${String(min).padStart(2, '0')}:00.000Z`,
        })),
        recentStockIns: [14, 12, 10, 8, 6, 4, 2].map((min, idx) => ({
          quantityChange: idx + 1,
          at: `2026-12-05T04:${String(min).padStart(2, '0')}:00.000Z`,
          productName: `Produk ${idx + 1}`,
        })),
      },
    ]);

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

