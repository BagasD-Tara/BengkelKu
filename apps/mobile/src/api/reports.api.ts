import {
  DateRangeQueryParams,
  MovementType,
  PaymentMethod,
  ReportPeriod,
  SalesReport,
  StockReportItem,
  TopProductReportItem,
  TopProductsReportQueryParams,
  TransactionStatus,
  computeStockStatus,
} from '@bengkelku/shared';
import {
  MOCK_PRODUCTS,
  MOCK_STOCK_MOVEMENTS,
  MOCK_TRANSACTIONS,
  delayMock,
} from '../mocks/mockData';
import { USE_MOCK, apiGetData } from './client';

function buildQueryString(params: Record<string, unknown>): string {
  const entries = Object.entries(params).filter(
    ([, val]) => val !== undefined && val !== '' && val !== null,
  );
  if (entries.length === 0) return '';
  return (
    '?' +
    entries
      .map(
        ([key, val]) =>
          `${encodeURIComponent(key)}=${encodeURIComponent(String(val))}`,
      )
      .join('&')
  );
}

function getWibYmd(date: Date): string {
  const wibMs = date.getTime() + 7 * 60 * 60 * 1000;
  return new Date(wibMs).toISOString().slice(0, 10);
}

function resolveMockDateBounds(params: DateRangeQueryParams): {
  startYmd: string;
  endYmd: string;
} {
  const now = new Date();
  const today = getWibYmd(now);
  const period = params.period ?? ReportPeriod.TODAY;

  if (period === ReportPeriod.CUSTOM && params.startDate && params.endDate) {
    return { startYmd: params.startDate, endYmd: params.endDate };
  }
  if (period === ReportPeriod.LAST_7_DAYS) {
    const start = new Date(now.getTime() - 6 * 86400000);
    return { startYmd: getWibYmd(start), endYmd: today };
  }
  if (period === ReportPeriod.THIS_MONTH) {
    return { startYmd: `${today.slice(0, 7)}-01`, endYmd: today };
  }
  return { startYmd: today, endYmd: today };
}

export const reportsApi = {
  async getSales(params: DateRangeQueryParams = {}): Promise<SalesReport> {
    if (USE_MOCK) {
      await delayMock(250);
      const { startYmd, endYmd } = resolveMockDateBounds(params);
      const inRange = MOCK_TRANSACTIONS.filter((t) => {
        const ymd = getWibYmd(new Date(t.transactionDate));
        return ymd >= startYmd && ymd <= endYmd;
      });

      const completed = inRange.filter(
        (t) => t.status === TransactionStatus.SELESAI,
      );
      const cancelled = inRange.filter(
        (t) => t.status === TransactionStatus.DIBATALKAN,
      );

      const methodMap = new Map<PaymentMethod, { count: number; total: number }>();
      const dailyMap = new Map<string, { count: number; total: number }>();

      for (const tx of completed) {
        const prevM = methodMap.get(tx.paymentMethod) ?? { count: 0, total: 0 };
        methodMap.set(tx.paymentMethod, {
          count: prevM.count + 1,
          total: prevM.total + tx.totalAmount,
        });

        const ymd = getWibYmd(new Date(tx.transactionDate));
        const prevD = dailyMap.get(ymd) ?? { count: 0, total: 0 };
        dailyMap.set(ymd, {
          count: prevD.count + 1,
          total: prevD.total + tx.totalAmount,
        });
      }

      return {
        summary: {
          transactionCount: completed.length,
          totalSales: completed.reduce((s, t) => s + t.totalAmount, 0),
          totalDiscount: completed.reduce((s, t) => s + t.discount, 0),
          cancelledCount: cancelled.length,
          cancelledAmount: cancelled.reduce((s, t) => s + t.totalAmount, 0),
        },
        byPaymentMethod: Array.from(methodMap.entries()).map(
          ([method, val]) => ({
            method,
            count: val.count,
            total: val.total,
          }),
        ),
        daily: Array.from(dailyMap.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([date, val]) => ({
            date,
            count: val.count,
            total: val.total,
          })),
      };
    }

    const qs = buildQueryString({
      period: params.period,
      startDate: params.startDate,
      endDate: params.endDate,
    });
    return apiGetData<SalesReport>(`/reports/sales${qs}`);
  },

  async getTopProducts(
    params: TopProductsReportQueryParams = {},
  ): Promise<TopProductReportItem[]> {
    if (USE_MOCK) {
      await delayMock(250);
      const { startYmd, endYmd } = resolveMockDateBounds(params);
      const limit = params.limit ?? 10;

      const map = new Map<string, TopProductReportItem>();
      for (const tx of MOCK_TRANSACTIONS) {
        if (tx.status !== TransactionStatus.SELESAI) continue;
        const ymd = getWibYmd(new Date(tx.transactionDate));
        if (ymd < startYmd || ymd > endYmd) continue;

        for (const item of tx.items ?? []) {
          const prod = MOCK_PRODUCTS.find((p) => p.id === item.productId);
          const prev = map.get(item.productId);
          if (prev) {
            prev.totalQuantity += item.quantity;
            prev.totalRevenue += item.subtotal;
          } else {
            map.set(item.productId, {
              productId: item.productId,
              code: prod?.code ?? '-',
              name: item.itemName,
              totalQuantity: item.quantity,
              totalRevenue: item.subtotal,
            });
          }
        }
      }

      return Array.from(map.values())
        .sort(
          (a, b) =>
            b.totalQuantity - a.totalQuantity ||
            b.totalRevenue - a.totalRevenue,
        )
        .slice(0, limit);
    }

    const qs = buildQueryString({
      period: params.period,
      startDate: params.startDate,
      endDate: params.endDate,
      limit: params.limit,
    });
    return apiGetData<TopProductReportItem[]>(`/reports/top-products${qs}`);
  },

  async getStock(
    params: DateRangeQueryParams = {},
  ): Promise<StockReportItem[]> {
    if (USE_MOCK) {
      await delayMock(250);
      const { startYmd, endYmd } = resolveMockDateBounds(params);

      return MOCK_PRODUCTS.filter((p) => p.isActive)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((p) => {
          const moves = MOCK_STOCK_MOVEMENTS.filter((m) => {
            if (m.productId !== p.id) return false;
            const ymd = getWibYmd(new Date(m.createdAt));
            return ymd >= startYmd && ymd <= endYmd;
          });

          const qtyIn = moves
            .filter((m) => m.movementType === MovementType.MASUK)
            .reduce((s, m) => s + m.quantityChange, 0);

          const qtyOut = moves
            .filter(
              (m) =>
                m.movementType === MovementType.JUAL ||
                m.movementType === MovementType.BATAL,
            )
            .reduce((s, m) => s - m.quantityChange, 0);

          return {
            productId: p.id,
            code: p.code,
            name: p.name,
            unit: p.unit,
            stockQuantity: p.stockQuantity,
            minimumStock: p.minimumStock,
            status: computeStockStatus(p.stockQuantity, p.minimumStock),
            qtyIn,
            qtyOut,
          };
        });
    }

    const qs = buildQueryString({
      period: params.period,
      startDate: params.startDate,
      endDate: params.endDate,
    });
    return apiGetData<StockReportItem[]>(`/reports/stock${qs}`);
  },
};

