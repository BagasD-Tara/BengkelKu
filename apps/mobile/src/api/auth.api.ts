import {
  ApiResponse,
  ErrorCode,
  LoginRequest,
  LoginResponse,
  Role,
  User,
} from '@bengkelku/shared';
import { MOCK_ACCOUNTS, delayMock } from '../mocks/mockData';
import {
  ApiClientError,
  USE_MOCK,
  apiGetData,
  apiRequest,
  getStoredToken,
} from './client';

export interface RegisterRequest {
  name: string;
  email: string;
  username: string;
  phone: string;
  password: string;
}

export const authApi = {
  async login(payload: LoginRequest): Promise<LoginResponse> {
    if (USE_MOCK) {
      await delayMock();
      const email = payload.email.trim().toLowerCase();
      const account = MOCK_ACCOUNTS.find((a) => a.user.email === email);
      if (!account || account.password !== payload.password) {
        throw new ApiClientError(
          401,
          ErrorCode.INVALID_CREDENTIALS,
          'Email atau kata sandi salah',
        );
      }
      if (!account.user.isActive) {
        throw new ApiClientError(
          403,
          ErrorCode.USER_INACTIVE,
          'Akun pengguna tidak aktif',
        );
      }
      return {
        accessToken: account.token,
        user: account.user,
      };
    }

    const res = await apiRequest<ApiResponse<LoginResponse>>('/auth/login', {
      method: 'POST',
      body: payload,
      skipAuth: true,
    });
    return res.data;
  },

  async register(payload: RegisterRequest): Promise<User> {
    if (USE_MOCK) {
      await delayMock(400);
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

    throw new ApiClientError(
      501,
      ErrorCode.FORBIDDEN,
      'Pendaftaran mandiri belum tersedia di server. Hubungi Owner Bengkel untuk pembuatan akun baru.',
    );
  },

  async me(): Promise<User> {
    if (USE_MOCK) {
      await delayMock(200);
      const token = await getStoredToken();
      const account = MOCK_ACCOUNTS.find((a) => a.token === token);
      if (!account) {
        throw new ApiClientError(
          401,
          ErrorCode.UNAUTHORIZED,
          'Sesi berakhir, silakan login ulang',
        );
      }
      return account.user;
    }

    return apiGetData<User>('/auth/me');
  },
};
