import {
  ApiResponse,
  CreateProductRequest,
  ErrorCode,
  MovementType,
  PaginatedResponse,
  Product,
  QueryProductsParams,
  Role,
  StockStatusFilter,
  UpdateProductRequest,
  User,
  computeStockStatus,
} from '@bengkelku/shared';
import {
  MOCK_CATEGORIES,
  MOCK_DASHBOARD,
  MOCK_PRODUCTS,
  MOCK_STOCK_MOVEMENTS,
  delayMock,
} from '../mocks/mockData';
import {
  ApiClientError,
  USE_MOCK,
  apiGetData,
  apiGetPaginated,
  apiRequest,
} from './client';

function buildQueryString(params: Record<string, unknown>): string {
  const entries = Object.entries(params).filter(
    ([, val]) => val !== undefined && val !== '' && val !== null,
  );
  if (entries.length === 0) return '';
  const query = entries
    .map(
      ([key, val]) =>
        `${encodeURIComponent(key)}=${encodeURIComponent(String(val))}`,
    )
    .join('&');
  return `?${query}`;
}

function serializeMockProduct(product: Product, role?: Role): Product {
  const stockStatus = computeStockStatus(
    product.stockQuantity,
    product.minimumStock,
  );
  if (role === Role.KASIR) {
    const { purchasePrice: _omitted, ...rest } = product;
    return { ...rest, stockStatus };
  }
  return { ...product, stockStatus };
}

export function refreshMockDashboardMetrics(): void {
  const active = MOCK_PRODUCTS.filter((p) => p.isActive);
  MOCK_DASHBOARD.activeProductCount = active.length;
  MOCK_DASHBOARD.lowStockCount = active.filter(
    (p) => p.stockQuantity > 0 && p.stockQuantity <= p.minimumStock,
  ).length;
  MOCK_DASHBOARD.outOfStockCount = active.filter(
    (p) => p.stockQuantity === 0,
  ).length;
  MOCK_DASHBOARD.lowStockItems = active
    .filter((p) => p.stockQuantity <= p.minimumStock)
    .sort((a, b) => a.stockQuantity - b.stockQuantity)
    .slice(0, 10)
    .map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      stockQuantity: p.stockQuantity,
      minimumStock: p.minimumStock,
    }));
}

export const productsApi = {
  async list(
    params: QueryProductsParams = {},
    role?: Role,
  ): Promise<PaginatedResponse<Product>> {
    if (USE_MOCK) {
      await delayMock(250);
      const page = params.page ?? 1;
      const limit = params.limit ?? 10;
      const search = params.search?.trim().toLowerCase() ?? '';

      const filtered = MOCK_PRODUCTS.filter((p) => {
        if (params.isActive !== undefined && p.isActive !== params.isActive) {
          return false;
        }
        if (params.categoryId && p.categoryId !== params.categoryId) {
          return false;
        }
        if (search) {
          const matchesName = p.name.toLowerCase().includes(search);
          const matchesCode = p.code.toLowerCase().includes(search);
          if (!matchesName && !matchesCode) return false;
        }
        if (params.stockStatus === StockStatusFilter.OUT) {
          return p.stockQuantity === 0;
        }
        if (params.stockStatus === StockStatusFilter.LOW) {
          return p.stockQuantity > 0 && p.stockQuantity <= p.minimumStock;
        }
        if (params.stockStatus === StockStatusFilter.AVAILABLE) {
          return p.stockQuantity > p.minimumStock;
        }
        return true;
      }).sort((a, b) => a.name.localeCompare(b.name));

      const total = filtered.length;
      const start = (page - 1) * limit;
      const paged = filtered
        .slice(start, start + limit)
        .map((p) => serializeMockProduct(p, role));

      return {
        data: paged,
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
      categoryId: params.categoryId,
      stockStatus: params.stockStatus,
      isActive: params.isActive,
    });
    return apiGetPaginated<Product>(`/products${qs}`);
  },

  async getById(id: string, role?: Role): Promise<Product> {
    if (USE_MOCK) {
      await delayMock(200);
      const found = MOCK_PRODUCTS.find((p) => p.id === id);
      if (!found) {
        throw new ApiClientError(
          404,
          ErrorCode.NOT_FOUND,
          'Barang tidak ditemukan',
        );
      }
      return serializeMockProduct(found, role);
    }
    return apiGetData<Product>(`/products/${id}`);
  },

  async create(
    payload: CreateProductRequest,
    currentUser?: User | null,
  ): Promise<Product> {
    if (USE_MOCK) {
      await delayMock(300);
      if (currentUser?.role !== Role.OWNER) {
        throw new ApiClientError(
          403,
          ErrorCode.FORBIDDEN,
          'Hanya Owner yang dapat menambah barang',
        );
      }
      const code = payload.code.trim();
      const exists = MOCK_PRODUCTS.some(
        (p) => p.code.toLowerCase() === code.toLowerCase(),
      );
      if (exists) {
        throw new ApiClientError(
          409,
          ErrorCode.CODE_ALREADY_EXISTS,
          `Kode barang ${code} sudah digunakan`,
        );
      }
      const category = MOCK_CATEGORIES.find((c) => c.id === payload.categoryId);
      const now = new Date().toISOString();
      const initialStock = payload.initialStock ?? 0;
      const minimumStock = payload.minimumStock ?? 0;
      const newProduct: Product = {
        id: `prod-${Date.now()}`,
        code,
        name: payload.name.trim(),
        categoryId: payload.categoryId,
        category: category
          ? { id: category.id, name: category.name }
          : undefined,
        brand: payload.brand?.trim() || null,
        purchasePrice: payload.purchasePrice,
        sellingPrice: payload.sellingPrice,
        stockQuantity: initialStock,
        minimumStock,
        unit: payload.unit.trim(),
        isActive: true,
        stockStatus: computeStockStatus(initialStock, minimumStock),
        createdAt: now,
        updatedAt: now,
      };
      MOCK_PRODUCTS.unshift(newProduct);

      if (initialStock > 0 && currentUser) {
        MOCK_STOCK_MOVEMENTS.unshift({
          id: `mov-${Date.now()}`,
          productId: newProduct.id,
          product: {
            id: newProduct.id,
            code: newProduct.code,
            name: newProduct.name,
            unit: newProduct.unit,
          },
          userId: currentUser.id,
          user: { id: currentUser.id, name: currentUser.name },
          movementType: MovementType.MASUK,
          quantityChange: initialStock,
          stockAfter: initialStock,
          unitCost: payload.purchasePrice,
          referenceId: null,
          notes: 'Stok awal',
          createdAt: now,
        });
      }
      refreshMockDashboardMetrics();
      return serializeMockProduct(newProduct, currentUser?.role);
    }

    const res = await apiRequest<ApiResponse<Product>>('/products', {
      method: 'POST',
      body: payload,
    });
    return res.data;
  },

  async update(
    id: string,
    payload: UpdateProductRequest,
    role?: Role,
  ): Promise<Product> {
    if (USE_MOCK) {
      await delayMock(300);
      if (role !== Role.OWNER) {
        throw new ApiClientError(
          403,
          ErrorCode.FORBIDDEN,
          'Hanya Owner yang dapat mengubah barang',
        );
      }
      const index = MOCK_PRODUCTS.findIndex((p) => p.id === id);
      if (index === -1) {
        throw new ApiClientError(
          404,
          ErrorCode.NOT_FOUND,
          'Barang tidak ditemukan',
        );
      }
      const existing = MOCK_PRODUCTS[index];
      const nextCode = payload.code?.trim() ?? existing.code;
      const duplicate = MOCK_PRODUCTS.some(
        (p) =>
          p.id !== id && p.code.toLowerCase() === nextCode.toLowerCase(),
      );
      if (duplicate) {
        throw new ApiClientError(
          409,
          ErrorCode.CODE_ALREADY_EXISTS,
          `Kode barang ${nextCode} sudah digunakan`,
        );
      }

      const nextCategoryId = payload.categoryId ?? existing.categoryId;
      const category = MOCK_CATEGORIES.find((c) => c.id === nextCategoryId);
      const nextMinStock = payload.minimumStock ?? existing.minimumStock;

      const updated: Product = {
        ...existing,
        code: nextCode,
        name: payload.name?.trim() ?? existing.name,
        categoryId: nextCategoryId,
        category: category
          ? { id: category.id, name: category.name }
          : existing.category,
        brand:
          payload.brand !== undefined
            ? payload.brand.trim() || null
            : existing.brand,
        purchasePrice: payload.purchasePrice ?? existing.purchasePrice,
        sellingPrice: payload.sellingPrice ?? existing.sellingPrice,
        unit: payload.unit?.trim() ?? existing.unit,
        minimumStock: nextMinStock,
        isActive: payload.isActive ?? existing.isActive,
        stockStatus: computeStockStatus(existing.stockQuantity, nextMinStock),
        updatedAt: new Date().toISOString(),
      };
      MOCK_PRODUCTS[index] = updated;
      refreshMockDashboardMetrics();
      return serializeMockProduct(updated, role);
    }

    const res = await apiRequest<ApiResponse<Product>>(`/products/${id}`, {
      method: 'PATCH',
      body: payload,
    });
    return res.data;
  },
};

