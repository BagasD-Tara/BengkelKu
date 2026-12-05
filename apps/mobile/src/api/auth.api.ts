import {
  ApiResponse,
  ErrorCode,
  LoginRequest,
  LoginResponse,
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

