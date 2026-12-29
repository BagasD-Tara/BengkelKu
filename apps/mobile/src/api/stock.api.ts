import {
  ApiResponse,
  ErrorCode,
  MovementType,
  PaginatedResponse,
  QueryStockMovementsParams,
  StockInRequest,
  StockMovement,
  User,
  computeStockStatus,
} from '@bengkelku/shared';
import {
  MOCK_DASHBOARD,
  MOCK_PRODUCTS,
  MOCK_STOCK_MOVEMENTS,
  delayMock,
} from '../mocks/mockData';
import {
  ApiClientError,
  USE_MOCK,
  apiGetPaginated,
  apiRequest,
} from './client';
import { refreshMockDashboardMetrics } from './products.api';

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

export const stockApi = {
  async stockIn(
    payload: StockInRequest,
    currentUser?: User | null,
  ): Promise<StockMovement> {
    if (USE_MOCK) {
      await delayMock(300);
      const idx = MOCK_PRODUCTS.findIndex((p) => p.id === payload.productId);
      if (idx === -1) {
        throw new ApiClientError(
          404,
          ErrorCode.NOT_FOUND,
          'Barang tidak ditemukan',
        );
      }
      const product = MOCK_PRODUCTS[idx];
      if (!product.isActive) {
        throw new ApiClientError(
          422,
          ErrorCode.PRODUCT_INACTIVE,
          `Barang ${product.name} sedang nonaktif`,
        );
      }

      const nextStock = product.stockQuantity + payload.quantity;
      const now = new Date().toISOString();
      MOCK_PRODUCTS[idx] = {
        ...product,
        stockQuantity: nextStock,
        stockStatus: computeStockStatus(nextStock, product.minimumStock),
        updatedAt: now,
      };

      const movement: StockMovement = {
        id: `mov-${Date.now()}`,
        productId: product.id,
        product: {
          id: product.id,
          code: product.code,
          name: product.name,
          unit: product.unit,
        },
        userId: currentUser?.id ?? 'unknown',
        user: {
          id: currentUser?.id ?? 'unknown',
          name: currentUser?.name ?? 'Pengguna',
        },
        movementType: MovementType.MASUK,
        quantityChange: payload.quantity,
        stockAfter: nextStock,
        unitCost: payload.unitCost,
        referenceId: null,
        notes: payload.notes?.trim() || null,
        createdAt: now,
      };

      MOCK_STOCK_MOVEMENTS.unshift(movement);
      MOCK_DASHBOARD.recentActivities.unshift({
        type: 'STOCK_IN',
        label: `Barang masuk ${product.name} (+${payload.quantity})`,
        at: now,
      });
      MOCK_DASHBOARD.recentActivities = MOCK_DASHBOARD.recentActivities.slice(
        0,
        10,
      );
      refreshMockDashboardMetrics();
      return movement;
    }

    const res = await apiRequest<ApiResponse<StockMovement>>('/stock-in', {
      method: 'POST',
      body: payload,
    });
    return res.data;
  },

  async listMovements(
    params: QueryStockMovementsParams = {},
  ): Promise<PaginatedResponse<StockMovement>> {
    if (USE_MOCK) {
      await delayMock(200);
      const page = params.page ?? 1;
      const limit = params.limit ?? 20;
      const filtered = MOCK_STOCK_MOVEMENTS.filter((m) => {
        if (params.productId && m.productId !== params.productId) return false;
        if (params.movementType && m.movementType !== params.movementType) {
          return false;
        }
        return true;
      });
      const total = filtered.length;
      const start = (page - 1) * limit;
      return {
        data: filtered.slice(start, start + limit),
        meta: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit) || 1,
        },
      };
    }

    const qs = buildQueryString({
      page: params.page,
      limit: params.limit,
      productId: params.productId,
      movementType: params.movementType,
      startDate: params.startDate,
      endDate: params.endDate,
    });
    return apiGetPaginated<StockMovement>(`/stock-movements${qs}`);
  },
};

