import {
  ApiResponse,
  CreateUserRequest,
  ErrorCode,
  PaginatedResponse,
  QueryUsersParams,
  Role,
  UpdateUserRequest,
  User,
} from '@bengkelku/shared';
import { MOCK_ACCOUNTS, delayMock } from '../mocks/mockData';
import {
  ApiClientError,
  USE_MOCK,
  apiGetPaginated,
  apiRequest,
} from './client';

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

export const usersApi = {
  async list(params: QueryUsersParams = {}): Promise<PaginatedResponse<User>> {
    if (USE_MOCK) {
      await delayMock(200);
      const page = params.page ?? 1;
      const limit = params.limit ?? 20;
      const search = params.search?.trim().toLowerCase() ?? '';

      const filtered = MOCK_ACCOUNTS.map((a) => a.user)
        .filter((u) => {
          if (params.isActive !== undefined && u.isActive !== params.isActive) {
            return false;
          }
          if (search) {
            return (
              u.name.toLowerCase().includes(search) ||
              u.email.toLowerCase().includes(search)
            );
          }
          return true;
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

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
      isActive: params.isActive,
    });
    return apiGetPaginated<User>(`/users${qs}`);
  },

  async create(payload: CreateUserRequest): Promise<User> {
    if (USE_MOCK) {
      await delayMock(250);
      const email = payload.email.trim().toLowerCase();
      const exists = MOCK_ACCOUNTS.some((a) => a.user.email === email);
      if (exists) {
        throw new ApiClientError(
          409,
          ErrorCode.EMAIL_ALREADY_EXISTS,
          'Email sudah terdaftar',
        );
      }
      const user: User = {
        id: `user-${Date.now()}`,
        name: payload.name.trim(),
        email,
        role: Role.KASIR,
        isActive: true,
        createdAt: new Date().toISOString(),
      };
      MOCK_ACCOUNTS.push({
        user,
        password: payload.password,
        token: `mock-jwt-kasir-${user.id}`,
      });
      return user;
    }

    const res = await apiRequest<ApiResponse<User>>('/users', {
      method: 'POST',
      body: payload,
    });
    return res.data;
  },

  async update(
    id: string,
    payload: UpdateUserRequest,
    currentUserId?: string,
  ): Promise<User> {
    if (USE_MOCK) {
      await delayMock(250);
      if (id === currentUserId && payload.isActive === false) {
        throw new ApiClientError(
          403,
          ErrorCode.FORBIDDEN,
          'Owner tidak dapat menonaktifkan akun dirinya sendiri',
        );
      }
      const idx = MOCK_ACCOUNTS.findIndex((a) => a.user.id === id);
      if (idx === -1) {
        throw new ApiClientError(
          404,
          ErrorCode.NOT_FOUND,
          'Pegawai tidak ditemukan',
        );
      }
      const current = MOCK_ACCOUNTS[idx];
      const updatedUser: User = {
        ...current.user,
        name: payload.name !== undefined ? payload.name.trim() : current.user.name,
        isActive:
          payload.isActive !== undefined
            ? payload.isActive
            : current.user.isActive,
      };
      MOCK_ACCOUNTS[idx] = {
        ...current,
        user: updatedUser,
        password: payload.password ?? current.password,
      };
      return updatedUser;
    }

    const res = await apiRequest<ApiResponse<User>>(`/users/${id}`, {
      method: 'PATCH',
      body: payload,
    });
    return res.data;
  },
};

