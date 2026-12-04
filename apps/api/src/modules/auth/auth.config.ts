import { ConfigService } from '@nestjs/config';
import type { StringValue } from 'ms';

const DEV_FALLBACK_JWT_SECRET = 'dev-fallback-secret-key';
const DEFAULT_JWT_EXPIRES_IN: StringValue = '7d';

export function getJwtSecret(configService: ConfigService): string {
  const secret = configService.get<string>('JWT_SECRET')?.trim();
  if (secret) {
    return secret;
  }

  const nodeEnv = configService.get<string>('NODE_ENV')?.trim();
  if (nodeEnv === 'production') {
    throw new Error('JWT_SECRET wajib dikonfigurasi di environment production');
  }

  return DEV_FALLBACK_JWT_SECRET;
}

export function getJwtExpiresIn(configService: ConfigService): StringValue {
  const expiresIn = configService.get<string>('JWT_EXPIRES_IN')?.trim();
  return (expiresIn || DEFAULT_JWT_EXPIRES_IN) as StringValue;
}

