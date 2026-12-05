import { ApiResponse } from '@bengkelku/shared';
import { apiRequest } from './client';

export interface HealthCheckResult {
  status: 'ok' | 'degraded' | string;
  database: 'up' | 'down' | string;
  timestamp: string;
  latencyMs: number;
}

export const healthApi = {
  async check(): Promise<HealthCheckResult> {
    const start = Date.now();
    const res = await apiRequest<
      ApiResponse<{ status: string; database: string; timestamp: string }>
    >('/health', {
      method: 'GET',
      skipAuth: true,
      timeoutMs: 8000,
    });
    return {
      ...res.data,
      latencyMs: Date.now() - start,
    };
  },
};

