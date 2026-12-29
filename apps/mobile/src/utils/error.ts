import { ErrorCode } from '@bengkelku/shared';
import { ApiClientError } from '../api/client';

export function getFriendlyErrorMessage(
  err: unknown,
  fallback = 'Terjadi kesalahan. Silakan coba lagi.',
): string {
  if (err instanceof ApiClientError) {
    switch (err.code) {
      case ErrorCode.INVALID_CREDENTIALS:
        return 'Email atau kata sandi salah.';
      case ErrorCode.UNAUTHORIZED:
        return 'Sesi login Anda telah berakhir. Silakan masuk kembali.';
      case ErrorCode.USER_INACTIVE:
        return 'Akun Anda sedang nonaktif. Hubungi Owner.';
      case ErrorCode.FORBIDDEN:
        return err.message || 'Anda tidak memiliki izin untuk aksi ini.';
      case ErrorCode.VALIDATION_ERROR:
        return err.message || 'Data yang dimasukkan belum valid. Periksa kembali isian Anda.';
      case ErrorCode.INSUFFICIENT_STOCK:
      case ErrorCode.PRODUCT_INACTIVE:
      case ErrorCode.CODE_ALREADY_EXISTS:
      case ErrorCode.EMAIL_ALREADY_EXISTS:
      case ErrorCode.CATEGORY_NAME_EXISTS:
      case ErrorCode.CATEGORY_IN_USE:
      case ErrorCode.TRANSACTION_ALREADY_CANCELLED:
      case ErrorCode.IDEMPOTENCY_KEY_CONFLICT:
      case ErrorCode.NOT_FOUND:
        return err.message;
      case 'TIMEOUT_ERROR':
      case 'NETWORK_ERROR':
        return err.message;
      case ErrorCode.INTERNAL_ERROR:
        return 'Terjadi gangguan pada server. Silakan coba beberapa saat lagi.';
      default:
        return err.message || fallback;
    }
  }

  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }

  return fallback;
}

export function shouldRetryQuery(
  failureCount: number,
  error: unknown,
): boolean {
  if (failureCount >= 1) return false;
  if (error instanceof ApiClientError) {
    // Jangan retry untuk error 4xx (validasi, auth, forbidden, conflict, not found)
    if (error.status >= 400 && error.status < 500) {
      return false;
    }
  }
  return true;
}

