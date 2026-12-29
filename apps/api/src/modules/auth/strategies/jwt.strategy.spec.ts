import { HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import { AppException } from '../../../common/errors/app.exception';
import { ErrorCode } from '../../../common/errors/error-codes';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  AuthenticatedUser,
  invalidateAuthUserCache,
  JwtStrategy,
} from './jwt.strategy';

describe('JwtStrategy cache', () => {
  const activeUser: AuthenticatedUser = {
    id: 'user-cache-1',
    name: 'Owner Cache',
    email: 'owner@bengkelku.id',
    role: Role.OWNER,
    isActive: true,
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
  };

  let prismaMock: {
    user: {
      findUnique: jest.Mock;
    };
  };
  let strategy: JwtStrategy;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-29T00:00:00.000Z'));
    invalidateAuthUserCache();

    prismaMock = {
      user: {
        findUnique: jest.fn(),
      },
    };

    const configMock = {
      get: jest.fn((key: string) => {
        if (key === 'JWT_SECRET') return 'unit-test-jwt-secret';
        if (key === 'NODE_ENV') return 'production';
        return undefined;
      }),
    };

    strategy = new JwtStrategy(
      configMock as unknown as ConfigService,
      prismaMock as unknown as PrismaService,
    );
  });

  afterEach(() => {
    invalidateAuthUserCache();
    jest.useRealTimers();
  });

  it('caches active user within TTL and refetches after TTL expires', async () => {
    prismaMock.user.findUnique.mockResolvedValue(activeUser);

    const first = await strategy.validate({
      sub: activeUser.id,
      role: Role.OWNER,
    });
    const second = await strategy.validate({
      sub: activeUser.id,
      role: Role.OWNER,
    });

    expect(first).toEqual(activeUser);
    expect(second).toEqual(activeUser);
    expect(prismaMock.user.findUnique).toHaveBeenCalledTimes(1);

    // Advance past 30s TTL
    jest.advanceTimersByTime(30 * 1000 + 1);

    await strategy.validate({ sub: activeUser.id, role: Role.OWNER });
    expect(prismaMock.user.findUnique).toHaveBeenCalledTimes(2);
  });

  it('invalidates cached user immediately when invalidateAuthUserCache is called', async () => {
    prismaMock.user.findUnique
      .mockResolvedValueOnce(activeUser)
      .mockResolvedValueOnce({ ...activeUser, isActive: false });

    await strategy.validate({ sub: activeUser.id, role: Role.OWNER });
    expect(prismaMock.user.findUnique).toHaveBeenCalledTimes(1);

    invalidateAuthUserCache(activeUser.id);

    await expect(
      strategy.validate({ sub: activeUser.id, role: Role.OWNER }),
    ).rejects.toMatchObject({
      code: ErrorCode.USER_INACTIVE,
      status: HttpStatus.FORBIDDEN,
    });
    expect(prismaMock.user.findUnique).toHaveBeenCalledTimes(2);
  });

  it('does not cache inactive users', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      ...activeUser,
      isActive: false,
    });

    await expect(
      strategy.validate({ sub: activeUser.id, role: Role.OWNER }),
    ).rejects.toBeInstanceOf(AppException);
    await expect(
      strategy.validate({ sub: activeUser.id, role: Role.OWNER }),
    ).rejects.toBeInstanceOf(AppException);

    expect(prismaMock.user.findUnique).toHaveBeenCalledTimes(2);
  });
});

