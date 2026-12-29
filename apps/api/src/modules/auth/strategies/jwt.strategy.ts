import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Role } from '@prisma/client';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AppException } from '../../../common/errors/app.exception';
import { ErrorCode } from '../../../common/errors/error-codes';
import { PrismaService } from '../../../prisma/prisma.service';
import { getJwtSecret } from '../auth.config';
import { USER_SAFE_SELECT } from '../auth.service';

export interface JwtPayload {
  sub: string;
  role: Role;
}

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  createdAt: Date;
}

const USER_CACHE_TTL_MS = 30 * 1000;
const USER_CACHE_MAX_SIZE = 500;

interface CachedUserEntry {
  user: AuthenticatedUser;
  expiresAt: number;
}

const authUserCache = new Map<string, CachedUserEntry>();

export function invalidateAuthUserCache(userId?: string): void {
  if (userId) {
    authUserCache.delete(userId);
    return;
  }
  authUserCache.clear();
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  private readonly cacheTtlMs: number;

  constructor(
    configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: getJwtSecret(configService),
    });
    this.cacheTtlMs =
      configService.get<string>('NODE_ENV') === 'test' ? 0 : USER_CACHE_TTL_MS;
  }

  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    if (!payload?.sub) {
      throw new AppException(
        ErrorCode.UNAUTHORIZED,
        'Token tidak valid',
        HttpStatus.UNAUTHORIZED,
      );
    }

    if (this.cacheTtlMs > 0) {
      const cached = authUserCache.get(payload.sub);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.user;
      }
      if (cached) {
        authUserCache.delete(payload.sub);
      }
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: USER_SAFE_SELECT,
    });

    if (!user) {
      authUserCache.delete(payload.sub);
      throw new AppException(
        ErrorCode.UNAUTHORIZED,
        'Token tidak valid',
        HttpStatus.UNAUTHORIZED,
      );
    }

    if (!user.isActive) {
      authUserCache.delete(payload.sub);
      throw new AppException(
        ErrorCode.USER_INACTIVE,
        'Akun pengguna tidak aktif',
        HttpStatus.FORBIDDEN,
      );
    }

    if (this.cacheTtlMs > 0) {
      if (authUserCache.size >= USER_CACHE_MAX_SIZE) {
        const oldestKey = authUserCache.keys().next().value;
        if (oldestKey !== undefined) {
          authUserCache.delete(oldestKey);
        }
      }
      authUserCache.set(payload.sub, {
        user,
        expiresAt: Date.now() + this.cacheTtlMs,
      });
    }

    return user;
  }
}

