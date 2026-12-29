import { Injectable } from '@nestjs/common';
import { DateRangeQueryDto } from '../../common/dto/date-range-query.dto';
import { resolveWibDateRange } from '../../common/utils/date-wib.util';
import { PrismaService } from '../../prisma/prisma.service';
import { computeStockStatus } from '../products/products.service';
import { ReportTopProductsQueryDto } from './dto/report-top-products-query.dto';

interface RawSalesReportRow {
  transactionCount: bigint | number | string;
  totalSales: bigint | number | string;
  totalDiscount: bigint | number | string;
  cancelledCount: bigint | number | string;
  cancelledAmount: bigint | number | string;
  byPaymentMethod: Array<{
    method: string;
    count: number | string;
    total: number | string;
  }> | null;
  daily: Array<{
    date: string;
    count: number | string;
    total: number | string;
  }> | null;
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSales(query: DateRangeQueryDto) {
    const { start, end } = resolveWibDateRange(
      query.period,
      query.startDate,
      query.endDate,
    );

    const rows = await this.prisma.$queryRaw<RawSalesReportRow[]>`
      WITH
        filtered AS (
          SELECT
            status,
            payment_method,
            total_amount,
            discount,
            transaction_date
          FROM transactions
          WHERE transaction_date >= ${start}
            AND transaction_date <= ${end}
        ),
        summary AS (
          SELECT
            COUNT(*) FILTER (WHERE status = 'SELESAI')::bigint AS "transactionCount",
            COALESCE(SUM(total_amount) FILTER (WHERE status = 'SELESAI'), 0)::bigint AS "totalSales",
            COALESCE(SUM(discount) FILTER (WHERE status = 'SELESAI'), 0)::bigint AS "totalDiscount",
            COUNT(*) FILTER (WHERE status = 'DIBATALKAN')::bigint AS "cancelledCount",
            COALESCE(SUM(total_amount) FILTER (WHERE status = 'DIBATALKAN'), 0)::bigint AS "cancelledAmount"
          FROM filtered
        ),
        by_method AS (
          SELECT
            payment_method::text AS "method",
            COUNT(*)::bigint AS "count",
            COALESCE(SUM(total_amount), 0)::bigint AS "total"
          FROM filtered
          WHERE status = 'SELESAI'
          GROUP BY payment_method
        ),
        by_day AS (
          SELECT
            TO_CHAR(transaction_date AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS "date",
            COUNT(*)::bigint AS "count",
            COALESCE(SUM(total_amount), 0)::bigint AS "total"
          FROM filtered
          WHERE status = 'SELESAI'
          GROUP BY 1
        )
      SELECT
        s."transactionCount",
        s."totalSales",
        s."totalDiscount",
        s."cancelledCount",
        s."cancelledAmount",
        COALESCE(
          (
            SELECT json_agg(row_to_json(bm) ORDER BY bm."method" ASC)
            FROM by_method bm
          ),
          '[]'::json
        ) AS "byPaymentMethod",
        COALESCE(
          (
            SELECT json_agg(row_to_json(bd) ORDER BY bd."date" ASC)
            FROM by_day bd
          ),
          '[]'::json
        ) AS "daily"
      FROM summary s
    `;

    const row = rows[0];

    return {
      summary: {
        transactionCount: Number(row?.transactionCount ?? 0),
        totalSales: Number(row?.totalSales ?? 0),
        totalDiscount: Number(row?.totalDiscount ?? 0),
        cancelledCount: Number(row?.cancelledCount ?? 0),
        cancelledAmount: Number(row?.cancelledAmount ?? 0),
      },
      byPaymentMethod: (row?.byPaymentMethod ?? []).map((item) => ({
        method: item.method,
        count: Number(item.count),
        total: Number(item.total),
      })),
      daily: (row?.daily ?? []).map((item) => ({
        date: item.date,
        count: Number(item.count),
        total: Number(item.total),
      })),
    };
  }

  async getTopProducts(query: ReportTopProductsQueryDto) {
    const { start, end } = resolveWibDateRange(
      query.period,
      query.startDate,
      query.endDate,
    );
    const limit = query.limit ?? 10;

    const rows = await this.prisma.$queryRaw<
      Array<{
        productId: string;
        code: string;
        name: string;
        totalQuantity: bigint;
        totalRevenue: bigint;
      }>
    >`
      SELECT
        ti.product_id AS "productId",
        p.code AS "code",
        p.name AS "name",
        SUM(ti.quantity)::bigint AS "totalQuantity",
        SUM(ti.subtotal)::bigint AS "totalRevenue"
      FROM transaction_items ti
      INNER JOIN transactions t ON t.id = ti.transaction_id
      INNER JOIN products p ON p.id = ti.product_id
      WHERE t.status = 'SELESAI'
        AND t.transaction_date >= ${start}
        AND t.transaction_date <= ${end}
      GROUP BY ti.product_id, p.code, p.name
      ORDER BY "totalQuantity" DESC, "totalRevenue" DESC
      LIMIT ${limit}
    `;

    return rows.map((row) => ({
      productId: row.productId,
      code: row.code,
      name: row.name,
      totalQuantity: Number(row.totalQuantity),
      totalRevenue: Number(row.totalRevenue),
    }));
  }

  async getStock(query: DateRangeQueryDto) {
    const { start, end } = resolveWibDateRange(
      query.period,
      query.startDate,
      query.endDate,
    );

    const rows = await this.prisma.$queryRaw<
      Array<{
        productId: string;
        code: string;
        name: string;
        unit: string;
        stockQuantity: number;
        minimumStock: number;
        qtyIn: bigint;
        qtyOut: bigint;
      }>
    >`
      SELECT
        p.id AS "productId",
        p.code AS "code",
        p.name AS "name",
        p.unit AS "unit",
        p.stock_quantity AS "stockQuantity",
        p.minimum_stock AS "minimumStock",
        COALESCE(SUM(CASE WHEN sm.movement_type = 'MASUK' THEN sm.quantity_change ELSE 0 END), 0)::bigint AS "qtyIn",
        COALESCE(SUM(
          CASE
            WHEN sm.movement_type = 'JUAL' THEN -sm.quantity_change
            WHEN sm.movement_type = 'BATAL' THEN -sm.quantity_change
            ELSE 0
          END
        ), 0)::bigint AS "qtyOut"
      FROM products p
      LEFT JOIN stock_movements sm
        ON sm.product_id = p.id
        AND sm.created_at >= ${start}
        AND sm.created_at <= ${end}
      WHERE p.is_active = true
      GROUP BY p.id, p.code, p.name, p.unit, p.stock_quantity, p.minimum_stock
      ORDER BY p.name ASC
    `;

    return rows.map((row) => ({
      productId: row.productId,
      code: row.code,
      name: row.name,
      unit: row.unit,
      stockQuantity: row.stockQuantity,
      minimumStock: row.minimumStock,
      status: computeStockStatus(row.stockQuantity, row.minimumStock),
      qtyIn: Number(row.qtyIn),
      qtyOut: Number(row.qtyOut),
    }));
  }
}
