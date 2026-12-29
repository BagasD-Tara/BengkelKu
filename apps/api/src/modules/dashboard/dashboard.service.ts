import { Injectable } from '@nestjs/common';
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

interface RawLowStockRow {
  id: string;
  code: string;
  name: string;
  stockQuantity: number;
  minimumStock: number;
}

interface RawTopProductRow {
  productId: string;
  name: string;
  totalQuantity: number | string;
}

interface RawRecentTransactionRow {
  transactionNumber: string;
  totalAmount: number;
  status: string;
  at: string;
}

interface RawRecentStockInRow {
  quantityChange: number;
  at: string;
  productName: string;
}

interface RawDashboardSummaryRow {
  todayRevenue: bigint | number | string;
  todayTransactionCount: bigint | number | string;
  activeProductCount: bigint | number | string;
  lowStockCount: bigint | number | string;
  outOfStockCount: bigint | number | string;
  lowStockItems: RawLowStockRow[] | null;
  topProducts: RawTopProductRow[] | null;
  recentTransactions: RawRecentTransactionRow[] | null;
  recentStockIns: RawRecentStockInRow[] | null;
}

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

    const rows = await this.prisma.$queryRaw<RawDashboardSummaryRow[]>`
      WITH
        today_sales AS (
          SELECT
            COALESCE(SUM(total_amount), 0)::bigint AS "todayRevenue",
            COUNT(*)::bigint AS "todayTransactionCount"
          FROM transactions
          WHERE status = 'SELESAI'
            AND transaction_date >= ${todayStart}
            AND transaction_date <= ${todayEnd}
        ),
        product_stats AS (
          SELECT
            COUNT(*)::bigint AS "activeProductCount",
            COUNT(*) FILTER (WHERE stock_quantity > 0 AND stock_quantity <= minimum_stock)::bigint AS "lowStockCount",
            COUNT(*) FILTER (WHERE stock_quantity = 0)::bigint AS "outOfStockCount"
          FROM products
          WHERE is_active = true
        ),
        low_stock_rows AS (
          SELECT
            id,
            code,
            name,
            stock_quantity AS "stockQuantity",
            minimum_stock AS "minimumStock"
          FROM products
          WHERE is_active = true
            AND stock_quantity <= minimum_stock
          ORDER BY stock_quantity ASC, name ASC
          LIMIT ${LOW_STOCK_ITEMS_LIMIT}
        ),
        top_product_rows AS (
          SELECT
            ti.product_id AS "productId",
            p.name AS "name",
            SUM(ti.quantity)::bigint AS "totalQuantity",
            SUM(ti.subtotal)::bigint AS "totalRevenue"
          FROM transaction_items ti
          INNER JOIN transactions t ON t.id = ti.transaction_id
          INNER JOIN products p ON p.id = ti.product_id
          WHERE t.status = 'SELESAI'
            AND t.transaction_date >= ${sevenDaysStart}
            AND t.transaction_date <= ${todayEnd}
          GROUP BY ti.product_id, p.name
          ORDER BY "totalQuantity" DESC, "totalRevenue" DESC, p.name ASC
          LIMIT ${TOP_PRODUCTS_LIMIT}
        ),
        recent_tx AS (
          SELECT
            transaction_number AS "transactionNumber",
            total_amount AS "totalAmount",
            status::text AS "status",
            to_char(transaction_date, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "at"
          FROM transactions
          ORDER BY transaction_date DESC
          LIMIT ${RECENT_ACTIVITIES_LIMIT}
        ),
        recent_stock_in AS (
          SELECT
            sm.quantity_change AS "quantityChange",
            to_char(sm.created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "at",
            p.name AS "productName"
          FROM stock_movements sm
          INNER JOIN products p ON p.id = sm.product_id
          WHERE sm.movement_type = 'MASUK'
          ORDER BY sm.created_at DESC
          LIMIT ${RECENT_ACTIVITIES_LIMIT}
        )
      SELECT
        ts."todayRevenue",
        ts."todayTransactionCount",
        ps."activeProductCount",
        ps."lowStockCount",
        ps."outOfStockCount",
        COALESCE(
          (
            SELECT json_agg(
              row_to_json(l)
              ORDER BY l."stockQuantity" ASC, l.name ASC
            )
            FROM low_stock_rows l
          ),
          '[]'::json
        ) AS "lowStockItems",
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'productId', tp."productId",
                'name', tp.name,
                'totalQuantity', tp."totalQuantity"
              )
              ORDER BY tp."totalQuantity" DESC, tp."totalRevenue" DESC, tp.name ASC
            )
            FROM top_product_rows tp
          ),
          '[]'::json
        ) AS "topProducts",
        COALESCE(
          (
            SELECT json_agg(row_to_json(rt) ORDER BY rt."at" DESC)
            FROM recent_tx rt
          ),
          '[]'::json
        ) AS "recentTransactions",
        COALESCE(
          (
            SELECT json_agg(row_to_json(rs) ORDER BY rs."at" DESC)
            FROM recent_stock_in rs
          ),
          '[]'::json
        ) AS "recentStockIns"
      FROM today_sales ts
      CROSS JOIN product_stats ps
    `;

    const row = rows[0];
    const lowStockItems: DashboardLowStockItem[] = (
      row?.lowStockItems ?? []
    ).map((item) => ({
      id: item.id,
      code: item.code,
      name: item.name,
      stockQuantity: Number(item.stockQuantity),
      minimumStock: Number(item.minimumStock),
      stockStatus: computeStockStatus(
        Number(item.stockQuantity),
        Number(item.minimumStock),
      ),
    }));

    const topProducts: DashboardTopProduct[] = (row?.topProducts ?? []).map(
      (item) => ({
        productId: item.productId,
        name: item.name,
        totalQuantity: Number(item.totalQuantity),
      }),
    );

    const recentActivities: DashboardActivity[] = [
      ...(row?.recentTransactions ?? []).map((t) => ({
        type: 'TRANSACTION' as const,
        label: `${t.transactionNumber} - Rp${Number(t.totalAmount).toLocaleString('id-ID')} (${t.status})`,
        at: t.at,
        timestamp: new Date(t.at).getTime(),
      })),
      ...(row?.recentStockIns ?? []).map((m) => ({
        type: 'STOCK_IN' as const,
        label: `Barang masuk ${m.productName} (+${m.quantityChange})`,
        at: m.at,
        timestamp: new Date(m.at).getTime(),
      })),
    ]
      .sort((a, b) => b.timestamp - a.timestamp || a.label.localeCompare(b.label))
      .slice(0, RECENT_ACTIVITIES_LIMIT)
      .map(({ type, label, at }) => ({ type, label, at }));

    return {
      todayRevenue: Number(row?.todayRevenue ?? 0),
      todayTransactionCount: Number(row?.todayTransactionCount ?? 0),
      activeProductCount: Number(row?.activeProductCount ?? 0),
      lowStockCount: Number(row?.lowStockCount ?? 0),
      outOfStockCount: Number(row?.outOfStockCount ?? 0),
      lowStockItems,
      topProducts,
      recentActivities,
    };
  }
}
