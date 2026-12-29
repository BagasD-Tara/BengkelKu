import {
  ApiErrorResponse,
  ApiResponse,
  ErrorCode,
  PaginatedResponse,
} from '@bengkelku/shared';
import {
  deleteStorageItem,
  getStorageItem,
  setStorageItem,
} from '../utils/storage';

const TOKEN_KEY = 'bengkelku_access_token';
const DEFAULT_TIMEOUT_MS = 15000;

export const API_BASE_URL =
  (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000').replace(
    /\/+$/,
    '',
  ) + '/api';

export const USE_MOCK = process.env.EXPO_PUBLIC_USE_MOCK === 'true';

export class ApiClientError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

let onUnauthorizedCallback: ((reason: string) => void) | null = null;

export function setOnUnauthorized(
  callback: ((reason: string) => void) | null,
): void {
  onUnauthorizedCallback = callback;
}

let cachedToken: string | null | undefined = undefined;

export async function getStoredToken(): Promise<string | null> {
  if (cachedToken !== undefined) {
    return cachedToken;
  }
  cachedToken = await getStorageItem(TOKEN_KEY);
  return cachedToken;
}

export async function setStoredToken(token: string): Promise<void> {
  await setStorageItem(TOKEN_KEY, token);
  cachedToken = token;
}

export async function clearStoredToken(): Promise<void> {
  cachedToken = null;
  await deleteStorageItem(TOKEN_KEY);
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  skipAuth?: boolean;
  timeoutMs?: number;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const {
    method = 'GET',
    body,
    headers = {},
    skipAuth = false,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  } = options;

  const requestHeaders: Record<string, string> = {
    Accept: 'application/json',
    ...headers,
  };

  if (body !== undefined) {
    requestHeaders['Content-Type'] = 'application/json';
  }

  if (!skipAuth) {
    const token = await getStoredToken();
    if (token) {
      requestHeaders.Authorization = `Bearer ${token}`;
    }
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${normalizedPath}`, {
      method,
      headers: requestHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    if (isAbort) {
      throw new ApiClientError(
        0,
        'TIMEOUT_ERROR',
        'Server tidak merespons (timeout). Periksa koneksi atau status server.',
      );
    }
    throw new ApiClientError(
      0,
      'NETWORK_ERROR',
      'Tidak dapat terhubung ke server. Periksa koneksi internet atau URL API.',
    );
  } finally {
    clearTimeout(timeoutId);
  }

  const text = await response.text();
  let json: unknown = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }

  if (!response.ok) {
    const errBody = (json ?? {}) as Partial<
      Omit<ApiErrorResponse, 'message'> & { message?: string | string[] }
    >;
    const code = errBody.code ?? ErrorCode.INTERNAL_ERROR;
    const rawMessage = Array.isArray(errBody.message)
      ? errBody.message.join(', ')
      : errBody.message;
    const message =
      rawMessage?.trim() || `Permintaan gagal dengan status ${response.status}`;

    const shouldLogout =
      !skipAuth &&
      (response.status === 401 ||
        (response.status === 403 && code === ErrorCode.USER_INACTIVE));

    if (shouldLogout) {
      await clearStoredToken();
      const reason =
        code === ErrorCode.USER_INACTIVE
          ? 'Akun Anda telah dinonaktifkan. Hubungi Owner.'
          : 'Sesi login Anda telah berakhir. Silakan masuk kembali.';
      onUnauthorizedCallback?.(reason);
    }

    throw new ApiClientError(response.status, code, message);
  }

  return json as T;
}

export async function apiGetData<T>(path: string): Promise<T> {
  const res = await apiRequest<ApiResponse<T>>(path, { method: 'GET' });
  return res.data;
}

export async function apiGetPaginated<T>(
  path: string,
): Promise<PaginatedResponse<T>> {
  return apiRequest<PaginatedResponse<T>>(path, { method: 'GET' });
}
