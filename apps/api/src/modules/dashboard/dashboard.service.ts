import { Injectable } from '@nestjs/common';
import { MovementType, TransactionStatus } from '@prisma/client';
import { endOfWibDay, startOfWibDay } from '../../common/utils/date-wib.util';
import { PrismaService } from '../../prisma/prisma.service';
import {
  computeStockStatus,
  ProductStockStatus,
} from '../products/products.service';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const TOP_PRODUCTS_DAYS = 7;
const TOP_PRODUCTS_LIMIT = 5;
const LOW_STOCK_ITEMS_LIMIT = 10;
const RECENT_ACTIVITIES_LIMIT = 10;

export interface DashboardLowStockItem {
  id: string;
  code: string;
  name: string;
  stockQuantity: number;
  minimumStock: number;
  stockStatus: ProductStockStatus;
}

export interface DashboardTopProduct {
  productId: string;
  name: string;
  totalQuantity: number;
}

export type DashboardActivityType = 'TRANSACTION' | 'STOCK_IN';

export interface DashboardActivity {
  type: DashboardActivityType;
  label: string;
  at: string;
}

export interface DashboardSummary {
  todayRevenue: number;
  todayTransactionCount: number;
  activeProductCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  lowStockItems: DashboardLowStockItem[];
  topProducts: DashboardTopProduct[];
  recentActivities: DashboardActivity[];
}

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary(): Promise<DashboardSummary> {
    const now = new Date();
    const todayStart = startOfWibDay(now);
    const todayEnd = endOfWibDay(now);
    const sevenDaysStart = startOfWibDay(
      new Date(now.getTime() - (TOP_PRODUCTS_DAYS - 1) * ONE_DAY_MS),
    );

    const [
      todaySalesAgg,
      activeProductCount,
      lowStockCount,
      outOfStockCount,
      lowStockRows,
      topProductsRaw,
      recentTransactions,
      recentStockIns,
    ] = await Promise.all([
      this.prisma.transaction.aggregate({
        where: {
          status: TransactionStatus.SELESAI,
          transactionDate: { gte: todayStart, lte: todayEnd },
        },
        _sum: { totalAmount: true },
        _count: { _all: true },
      }),
      this.prisma.product.count({ where: { isActive: true } }),
      this.prisma.product.count({
        where: {
          isActive: true,
          AND: [
            { stockQuantity: { gt: 0 } },
            { stockQuantity: { lte: this.prisma.product.fields.minimumStock } },
          ],
        },
      }),
      this.prisma.product.count({
        where: { isActive: true, stockQuantity: 0 },
      }),
      this.prisma.product.findMany({
        where: {
          isActive: true,
          stockQuantity: { lte: this.prisma.product.fields.minimumStock },
        },
        select: {
          id: true,
          code: true,
          name: true,
          stockQuantity: true,
          minimumStock: true,
        },
        orderBy: [{ stockQuantity: 'asc' }, { name: 'asc' }],
        take: LOW_STOCK_ITEMS_LIMIT,
      }),
      this.prisma.$queryRaw<
        Array<{ productId: string; name: string; totalQuantity: bigint | number | string }>
      >`
        SELECT
          ti.product_id AS "productId",
          p.name AS "name",
          SUM(ti.quantity)::bigint AS "totalQuantity"
        FROM transaction_items ti
        INNER JOIN transactions t ON t.id = ti.transaction_id
        INNER JOIN products p ON p.id = ti.product_id
        WHERE t.status = 'SELESAI'
          AND t.transaction_date >= ${sevenDaysStart}
          AND t.transaction_date <= ${todayEnd}
        GROUP BY ti.product_id, p.name
        ORDER BY "totalQuantity" DESC, SUM(ti.subtotal) DESC, p.name ASC
        LIMIT ${TOP_PRODUCTS_LIMIT}
      `,
      this.prisma.transaction.findMany({
        orderBy: { transactionDate: 'desc' },
        take: RECENT_ACTIVITIES_LIMIT,
        select: {
          transactionNumber: true,
          totalAmount: true,
          status: true,
          transactionDate: true,
        },
      }),
      this.prisma.stockMovement.findMany({
        where: { movementType: MovementType.MASUK },
        orderBy: { createdAt: 'desc' },
        take: RECENT_ACTIVITIES_LIMIT,
        select: {
          quantityChange: true,
          createdAt: true,
          product: { select: { name: true } },
        },
      }),
    ]);

    const lowStockItems: DashboardLowStockItem[] = lowStockRows.map((item) => ({
      id: item.id,
      code: item.code,
      name: item.name,
      stockQuantity: item.stockQuantity,
      minimumStock: item.minimumStock,
      stockStatus: computeStockStatus(item.stockQuantity, item.minimumStock),
    }));

    const topProducts: DashboardTopProduct[] = topProductsRaw.map((row) => ({
      productId: row.productId,
      name: row.name,
      totalQuantity: Number(row.totalQuantity),
    }));

    const recentActivities: DashboardActivity[] = [
      ...recentTransactions.map((t) => ({
        type: 'TRANSACTION' as const,
        label: `${t.transactionNumber} - Rp${t.totalAmount.toLocaleString('id-ID')} (${t.status})`,
        at: t.transactionDate.toISOString(),
        timestamp: t.transactionDate.getTime(),
      })),
      ...recentStockIns.map((m) => ({
        type: 'STOCK_IN' as const,
        label: `Barang masuk ${m.product.name} (+${m.quantityChange})`,
        at: m.createdAt.toISOString(),
        timestamp: m.createdAt.getTime(),
      })),
    ]
      .sort((a, b) => b.timestamp - a.timestamp || a.label.localeCompare(b.label))
      .slice(0, RECENT_ACTIVITIES_LIMIT)
      .map(({ type, label, at }) => ({ type, label, at }));

    return {
      todayRevenue: todaySalesAgg._sum.totalAmount ?? 0,
      todayTransactionCount: todaySalesAgg._count._all,
      activeProductCount,
      lowStockCount,
      outOfStockCount,
      lowStockItems,
      topProducts,
      recentActivities,
    };
  }
}
