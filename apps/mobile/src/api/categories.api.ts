import {
  ApiResponse,
  Category,
  CreateCategoryRequest,
  ErrorCode,
  UpdateCategoryRequest,
} from '@bengkelku/shared';
import { MOCK_CATEGORIES, MOCK_PRODUCTS, delayMock } from '../mocks/mockData';
import {
  ApiClientError,
  USE_MOCK,
  apiGetData,
  apiRequest,
} from './client';

export const categoriesApi = {
  async getAll(): Promise<Category[]> {
    if (USE_MOCK) {
      await delayMock(200);
      return [...MOCK_CATEGORIES];
    }
    return apiGetData<Category[]>('/categories');
  },

  async create(payload: CreateCategoryRequest): Promise<Category> {
    if (USE_MOCK) {
      await delayMock(250);
      const name = payload.name.trim();
      const exists = MOCK_CATEGORIES.some(
        (c) => c.name.toLowerCase() === name.toLowerCase(),
      );
      if (exists) {
        throw new ApiClientError(
          409,
          ErrorCode.CATEGORY_NAME_EXISTS,
          `Kategori "${name}" sudah ada`,
        );
      }
      const created: Category = {
        id: `cat-${Date.now()}`,
        name,
        description: payload.description?.trim() || null,
      };
      MOCK_CATEGORIES.push(created);
      return created;
    }

    const res = await apiRequest<ApiResponse<Category>>('/categories', {
      method: 'POST',
      body: payload,
    });
    return res.data;
  },

  async update(id: string, payload: UpdateCategoryRequest): Promise<Category> {
    if (USE_MOCK) {
      await delayMock(250);
      const idx = MOCK_CATEGORIES.findIndex((c) => c.id === id);
      if (idx === -1) {
        throw new ApiClientError(
          404,
          ErrorCode.NOT_FOUND,
          'Kategori tidak ditemukan',
        );
      }
      const nextName = payload.name?.trim() ?? MOCK_CATEGORIES[idx].name;
      const duplicate = MOCK_CATEGORIES.some(
        (c) => c.id !== id && c.name.toLowerCase() === nextName.toLowerCase(),
      );
      if (duplicate) {
        throw new ApiClientError(
          409,
          ErrorCode.CATEGORY_NAME_EXISTS,
          `Kategori "${nextName}" sudah ada`,
        );
      }
      const updated: Category = {
        ...MOCK_CATEGORIES[idx],
        name: nextName,
        description:
          payload.description !== undefined
            ? payload.description.trim() || null
            : MOCK_CATEGORIES[idx].description,
      };
      MOCK_CATEGORIES[idx] = updated;
      return updated;
    }

    const res = await apiRequest<ApiResponse<Category>>(`/categories/${id}`, {
      method: 'PATCH',
      body: payload,
    });
    return res.data;
  },

  async remove(id: string): Promise<void> {
    if (USE_MOCK) {
      await delayMock(250);
      const inUse = MOCK_PRODUCTS.some((p) => p.categoryId === id);
      if (inUse) {
        throw new ApiClientError(
          409,
          ErrorCode.CATEGORY_IN_USE,
          'Kategori tidak dapat dihapus karena masih dipakai oleh barang',
        );
      }
      const idx = MOCK_CATEGORIES.findIndex((c) => c.id === id);
      if (idx === -1) {
        throw new ApiClientError(
          404,
          ErrorCode.NOT_FOUND,
          'Kategori tidak ditemukan',
        );
      }
      MOCK_CATEGORIES.splice(idx, 1);
      return;
    }

    await apiRequest<ApiResponse<unknown>>(`/categories/${id}`, {
      method: 'DELETE',
    });
  },
};
