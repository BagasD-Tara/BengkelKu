import {
  ApiResponse,
  CancelTransactionRequest,
  CreateTransactionRequest,
  ErrorCode,
  MovementType,
  PaginatedResponse,
  QueryTransactionsParams,
  Role,
  Transaction,
  TransactionItem,
  TransactionStatus,
  User,
  computeStockStatus,
} from '@bengkelku/shared';
import {
  MOCK_DASHBOARD,
  MOCK_PRODUCTS,
  MOCK_STOCK_MOVEMENTS,
  MOCK_TRANSACTIONS,
  delayMock,
} from '../mocks/mockData';
import {
  ApiClientError,
  USE_MOCK,
  apiGetData,
  apiGetPaginated,
  apiRequest,
} from './client';
import { refreshMockDashboardMetrics } from './products.api';

const mockIdempotencyStore = new Map<
  string,
  { userId: string; transaction: Transaction }
>();
let mockSequence = 2;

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

function getWibDateString(date: Date): string {
  const wibMs = date.getTime() + 7 * 60 * 60 * 1000;
  return new Date(wibMs).toISOString().slice(0, 10);
}

function refreshMockDashboardTransactions(): void {
  const todayWib = getWibDateString(new Date());
  const todayCompleted = MOCK_TRANSACTIONS.filter(
    (t) =>
      t.status === TransactionStatus.SELESAI &&
      getWibDateString(new Date(t.transactionDate)) === todayWib,
  );
  MOCK_DASHBOARD.todayRevenue = todayCompleted.reduce(
    (acc, t) => acc + t.totalAmount,
    0,
  );
  MOCK_DASHBOARD.todayTransactionCount = todayCompleted.length;

  const productQtyMap = new Map<
    string,
    { productId: string; name: string; totalQuantity: number }
  >();
  for (const t of MOCK_TRANSACTIONS) {
    if (t.status !== TransactionStatus.SELESAI) continue;
    for (const item of t.items ?? []) {
      const prev = productQtyMap.get(item.productId);
      if (prev) {
        prev.totalQuantity += item.quantity;
      } else {
        productQtyMap.set(item.productId, {
          productId: item.productId,
          name: item.itemName,
          totalQuantity: item.quantity,
        });
      }
    }
  }
  MOCK_DASHBOARD.topProducts = Array.from(productQtyMap.values())
    .sort((a, b) => b.totalQuantity - a.totalQuantity)
    .slice(0, 5);

  refreshMockDashboardMetrics();
}

export const transactionsApi = {
  async create(
    payload: CreateTransactionRequest,
    idempotencyKey: string,
    currentUser?: User | null,
  ): Promise<Transaction> {
    if (USE_MOCK) {
      await delayMock(350);
      const userId = currentUser?.id ?? 'unknown';
      const existing = mockIdempotencyStore.get(idempotencyKey);
      if (existing) {
        if (existing.userId !== userId) {
          throw new ApiClientError(
            409,
            ErrorCode.IDEMPOTENCY_KEY_CONFLICT,
            'Idempotency-Key sudah digunakan oleh pengguna lain',
          );
        }
        return existing.transaction;
      }

      if (!payload.items.length) {
        throw new ApiClientError(
          400,
          ErrorCode.VALIDATION_ERROR,
          'Minimal pilih 1 barang untuk transaksi',
        );
      }

      // Gabungkan item duplikat seperti backend
      const mergedMap = new Map<string, number>();
      for (const item of payload.items) {
        mergedMap.set(
          item.productId,
          (mergedMap.get(item.productId) ?? 0) + item.quantity,
        );
      }

      // Validasi semua barang dulu sebelum mutasi (atomik)
      const preparedItems: TransactionItem[] = [];
      let subtotal = 0;

      for (const [productId, quantity] of mergedMap.entries()) {
        const product = MOCK_PRODUCTS.find((p) => p.id === productId);
        if (!product) {
          throw new ApiClientError(
            404,
            ErrorCode.NOT_FOUND,
            'Barang tidak ditemukan',
          );
        }
        if (!product.isActive) {
          throw new ApiClientError(
            422,
            ErrorCode.PRODUCT_INACTIVE,
            `Barang ${product.name} sedang nonaktif`,
          );
        }
        if (product.stockQuantity < quantity) {
          throw new ApiClientError(
            409,
            ErrorCode.INSUFFICIENT_STOCK,
            `Stok ${product.name} tidak cukup. Tersedia ${product.stockQuantity}.`,
          );
        }

        const itemSubtotal = product.sellingPrice * quantity;
        subtotal += itemSubtotal;
        preparedItems.push({
          id: `ti-${Date.now()}-${productId}`,
          productId: product.id,
          itemName: product.name,
          quantity,
          unitPrice: product.sellingPrice,
          subtotal: itemSubtotal,
        });
      }

      const discount = payload.discount ?? 0;
      if (discount < 0 || discount > subtotal) {
        throw new ApiClientError(
          400,
          ErrorCode.VALIDATION_ERROR,
          'Diskon tidak boleh negatif atau melebihi subtotal',
        );
      }

      const totalAmount = subtotal - discount;
      const now = new Date();
      const nowIso = now.toISOString();
      const dateCompact = getWibDateString(now).replace(/-/g, '');
      const transactionNumber = `TRX-${dateCompact}-${String(mockSequence++).padStart(6, '0')}`;
      const trxId = `trx-${Date.now()}`;

      // Kurangi stok dan catat stock movement JUAL
      for (const item of preparedItems) {
        const idx = MOCK_PRODUCTS.findIndex((p) => p.id === item.productId);
        const prod = MOCK_PRODUCTS[idx];
        const nextStock = prod.stockQuantity - item.quantity;
        MOCK_PRODUCTS[idx] = {
          ...prod,
          stockQuantity: nextStock,
          stockStatus: computeStockStatus(nextStock, prod.minimumStock),
          updatedAt: nowIso,
        };

        MOCK_STOCK_MOVEMENTS.unshift({
          id: `mov-${Date.now()}-${item.productId}`,
          productId: prod.id,
          product: {
            id: prod.id,
            code: prod.code,
            name: prod.name,
            unit: prod.unit,
          },
          userId,
          user: { id: userId, name: currentUser?.name ?? 'Pengguna' },
          movementType: MovementType.JUAL,
          quantityChange: -item.quantity,
          stockAfter: nextStock,
          unitCost: null,
          referenceId: trxId,
          notes: `Penjualan ${transactionNumber}`,
          createdAt: nowIso,
        });
      }

      const created: Transaction = {
        id: trxId,
        transactionNumber,
        transactionDate: nowIso,
        status: TransactionStatus.SELESAI,
        subtotal,
        discount,
        totalAmount,
        paymentMethod: payload.paymentMethod,
        cancelReason: null,
        cancelledBy: null,
        cancelledAt: null,
        items: preparedItems,
        createdBy: { id: userId, name: currentUser?.name ?? 'Pengguna' },
      };

      MOCK_TRANSACTIONS.unshift(created);
      mockIdempotencyStore.set(idempotencyKey, {
        userId,
        transaction: created,
      });

      MOCK_DASHBOARD.recentActivities.unshift({
        type: 'TRANSACTION',
        label: `${transactionNumber} - Rp${totalAmount.toLocaleString('id-ID')} (SELESAI)`,
        at: nowIso,
      });
      MOCK_DASHBOARD.recentActivities = MOCK_DASHBOARD.recentActivities.slice(
        0,
        10,
      );
      refreshMockDashboardTransactions();

      return created;
    }

    const res = await apiRequest<ApiResponse<Transaction>>('/transactions', {
      method: 'POST',
      headers: {
        'Idempotency-Key': idempotencyKey,
      },
      body: payload,
    });
    return res.data;
  },

  async list(
    params: QueryTransactionsParams = {},
  ): Promise<PaginatedResponse<Transaction>> {
    if (USE_MOCK) {
      await delayMock(250);
      const page = params.page ?? 1;
      const limit = params.limit ?? 15;
      const search = params.search?.trim().toLowerCase() ?? '';

      const filtered = MOCK_TRANSACTIONS.filter((t) => {
        if (
          search &&
          !t.transactionNumber.toLowerCase().includes(search)
        ) {
          return false;
        }
        if (params.status && t.status !== params.status) return false;
        if (params.paymentMethod && t.paymentMethod !== params.paymentMethod) {
          return false;
        }
        const txDateWib = getWibDateString(new Date(t.transactionDate));
        if (params.startDate && txDateWib < params.startDate) return false;
        if (params.endDate && txDateWib > params.endDate) return false;
        return true;
      }).sort((a, b) => b.transactionDate.localeCompare(a.transactionDate));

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
      search: params.search?.trim() || undefined,
      startDate: params.startDate || undefined,
      endDate: params.endDate || undefined,
      status: params.status,
      paymentMethod: params.paymentMethod,
    });
    return apiGetPaginated<Transaction>(`/transactions${qs}`);
  },

  async getById(id: string): Promise<Transaction> {
    if (USE_MOCK) {
      await delayMock(200);
      const found = MOCK_TRANSACTIONS.find((t) => t.id === id);
      if (!found) {
        throw new ApiClientError(
          404,
          ErrorCode.NOT_FOUND,
          'Transaksi tidak ditemukan',
        );
      }
      return found;
    }

    return apiGetData<Transaction>(`/transactions/${id}`);
  },

  async cancel(
    id: string,
    payload: CancelTransactionRequest,
    currentUser?: User | null,
  ): Promise<Transaction> {
    if (USE_MOCK) {
      await delayMock(300);
      if (currentUser?.role !== Role.OWNER) {
        throw new ApiClientError(
          403,
          ErrorCode.FORBIDDEN,
          'Hanya Owner yang dapat membatalkan transaksi',
        );
      }
      const reason = payload.reason.trim();
      if (reason.length < 5) {
        throw new ApiClientError(
          400,
          ErrorCode.VALIDATION_ERROR,
          'Alasan pembatalan minimal 5 karakter',
        );
      }

      const idx = MOCK_TRANSACTIONS.findIndex((t) => t.id === id);
      if (idx === -1) {
        throw new ApiClientError(
          404,
          ErrorCode.NOT_FOUND,
          'Transaksi tidak ditemukan',
        );
      }
      const existing = MOCK_TRANSACTIONS[idx];
      if (existing.status === TransactionStatus.DIBATALKAN) {
        throw new ApiClientError(
          409,
          ErrorCode.TRANSACTION_ALREADY_CANCELLED,
          'Transaksi sudah dibatalkan sebelumnya',
        );
      }

      const nowIso = new Date().toISOString();
      const updated: Transaction = {
        ...existing,
        status: TransactionStatus.DIBATALKAN,
        cancelReason: reason,
        cancelledBy: {
          id: currentUser.id,
          name: currentUser.name,
        },
        cancelledAt: nowIso,
      };
      MOCK_TRANSACTIONS[idx] = updated;

      // Kembalikan stok + catat stock movement BATAL
      for (const item of existing.items ?? []) {
        const pIdx = MOCK_PRODUCTS.findIndex((p) => p.id === item.productId);
        if (pIdx !== -1) {
          const prod = MOCK_PRODUCTS[pIdx];
          const nextStock = prod.stockQuantity + item.quantity;
          MOCK_PRODUCTS[pIdx] = {
            ...prod,
            stockQuantity: nextStock,
            stockStatus: computeStockStatus(nextStock, prod.minimumStock),
            updatedAt: nowIso,
          };

          MOCK_STOCK_MOVEMENTS.unshift({
            id: `mov-${Date.now()}-${item.productId}`,
            productId: prod.id,
            product: {
              id: prod.id,
              code: prod.code,
              name: prod.name,
              unit: prod.unit,
            },
            userId: currentUser.id,
            user: { id: currentUser.id, name: currentUser.name },
            movementType: MovementType.BATAL,
            quantityChange: item.quantity,
            stockAfter: nextStock,
            unitCost: null,
            referenceId: existing.id,
            notes: reason,
            createdAt: nowIso,
          });
        }
      }

      refreshMockDashboardTransactions();
      return updated;
    }

    const res = await apiRequest<ApiResponse<Transaction>>(
      `/transactions/${id}/cancel`,
      {
        method: 'POST',
        body: payload,
      },
    );
    return res.data;
  },
};

