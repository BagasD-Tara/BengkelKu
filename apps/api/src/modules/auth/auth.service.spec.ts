import { ExecutionContext, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PrismaService } from '../../prisma/prisma.service';
import { getJwtExpiresIn, getJwtSecret } from './auth.config';
import { AuthService } from './auth.service';
import { JwtStrategy } from './strategies/jwt.strategy';

describe('AuthService, JwtStrategy, Guards & Config', () => {
  let authService: AuthService;
  let prismaMock: { user: { findUnique: jest.Mock } };
  let jwtServiceMock: { signAsync: jest.Mock };

  beforeEach(() => {
    prismaMock = {
      user: {
        findUnique: jest.fn(),
      },
    };
    jwtServiceMock = {
      signAsync: jest.fn().mockResolvedValue('signed-jwt-token'),
    };
    authService = new AuthService(
      prismaMock as unknown as PrismaService,
      jwtServiceMock as unknown as JwtService,
    );
  });

  describe('AuthService.login', () => {
    it('logs in active user, normalizes email, signs { sub, role }, and omits passwordHash', async () => {
      const hash = await bcrypt.hash('Password123!', 10);
      const createdAt = new Date('2026-11-21T03:16:24.000Z');
      prismaMock.user.findUnique.mockResolvedValue({
        id: 'u-1',
        name: 'Owner',
        email: 'owner@bengkelku.id',
        passwordHash: hash,
        role: Role.OWNER,
        isActive: true,
        createdAt,
      });

      const result = await authService.login({
        email: '  OWNER@bengkelku.id  ',
        password: 'Password123!',
      });

      expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'owner@bengkelku.id' },
      });
      expect(jwtServiceMock.signAsync).toHaveBeenCalledWith({
        sub: 'u-1',
        role: Role.OWNER,
      });
      expect(result).toEqual({
        accessToken: 'signed-jwt-token',
        user: {
          id: 'u-1',
          name: 'Owner',
          email: 'owner@bengkelku.id',
          role: Role.OWNER,
          isActive: true,
          createdAt,
        },
      });
      expect(result.user).not.toHaveProperty('passwordHash');
    });

    it('rejects unknown email with 401 INVALID_CREDENTIALS', async () => {
      prismaMock.user.findUnique.mockResolvedValue(null);

      await expect(
        authService.login({
          email: 'tidakada@bengkelku.id',
          password: 'Password123!',
        }),
      ).rejects.toMatchObject({
        code: ErrorCode.INVALID_CREDENTIALS,
        status: HttpStatus.UNAUTHORIZED,
      });
    });

    it('rejects wrong password with 401 INVALID_CREDENTIALS', async () => {
      const hash = await bcrypt.hash('Password123!', 4);
      prismaMock.user.findUnique.mockResolvedValue({
        id: 'u-1',
        email: 'owner@bengkelku.id',
        passwordHash: hash,
        role: Role.OWNER,
        isActive: true,
      });

      await expect(
        authService.login({
          email: 'owner@bengkelku.id',
          password: 'WrongPassword',
        }),
      ).rejects.toMatchObject({
        code: ErrorCode.INVALID_CREDENTIALS,
        status: HttpStatus.UNAUTHORIZED,
      });
    });

    it('rejects inactive user with valid password using 403 USER_INACTIVE', async () => {
      const hash = await bcrypt.hash('Password123!', 4);
      prismaMock.user.findUnique.mockResolvedValue({
        id: 'u-2',
        email: 'kasir@bengkelku.id',
        passwordHash: hash,
        role: Role.KASIR,
        isActive: false,
      });

      await expect(
        authService.login({
          email: 'kasir@bengkelku.id',
          password: 'Password123!',
        }),
      ).rejects.toMatchObject({
        code: ErrorCode.USER_INACTIVE,
        status: HttpStatus.FORBIDDEN,
      });
    });

    it('rejects inactive user with wrong password using 401 INVALID_CREDENTIALS', async () => {
      const hash = await bcrypt.hash('Password123!', 4);
      prismaMock.user.findUnique.mockResolvedValue({
        id: 'u-2',
        email: 'kasir@bengkelku.id',
        passwordHash: hash,
        role: Role.KASIR,
        isActive: false,
      });

      await expect(
        authService.login({
          email: 'kasir@bengkelku.id',
          password: 'WrongPassword',
        }),
      ).rejects.toMatchObject({
        code: ErrorCode.INVALID_CREDENTIALS,
        status: HttpStatus.UNAUTHORIZED,
      });
    });
  });

  describe('AuthService.getProfile', () => {
    it('returns safe user profile for active user', async () => {
      const createdAt = new Date('2026-11-21T03:16:24.000Z');
      prismaMock.user.findUnique.mockResolvedValue({
        id: 'u-1',
        name: 'Owner',
        email: 'owner@bengkelku.id',
        role: Role.OWNER,
        isActive: true,
        createdAt,
      });

      const result = await authService.getProfile('u-1');
      expect(result).toEqual({
        id: 'u-1',
        name: 'Owner',
        email: 'owner@bengkelku.id',
        role: Role.OWNER,
        isActive: true,
        createdAt,
      });
      expect(result).not.toHaveProperty('passwordHash');
    });

    it('rejects missing user with 404 NOT_FOUND', async () => {
      prismaMock.user.findUnique.mockResolvedValue(null);

      await expect(authService.getProfile('u-missing')).rejects.toMatchObject({
        code: ErrorCode.NOT_FOUND,
        status: HttpStatus.NOT_FOUND,
      });
    });

    it('rejects inactive user with 403 USER_INACTIVE', async () => {
      prismaMock.user.findUnique.mockResolvedValue({
        id: 'u-2',
        name: 'Kasir Nonaktif',
        email: 'kasir@bengkelku.id',
        role: Role.KASIR,
        isActive: false,
        createdAt: new Date(),
      });

      await expect(authService.getProfile('u-2')).rejects.toMatchObject({
        code: ErrorCode.USER_INACTIVE,
        status: HttpStatus.FORBIDDEN,
      });
    });
  });

  describe('JwtStrategy.validate', () => {
    let strategy: JwtStrategy;

    beforeEach(() => {
      const configService = {
        get: jest.fn((key: string) =>
          key === 'JWT_SECRET' ? 'test-jwt-secret' : undefined,
        ),
      } as unknown as ConfigService;
      strategy = new JwtStrategy(
        configService,
        prismaMock as unknown as PrismaService,
      );
    });

    it('loads active user from DB on each request', async () => {
      const user = {
        id: 'u-1',
        name: 'Owner',
        email: 'owner@bengkelku.id',
        role: Role.OWNER,
        isActive: true,
        createdAt: new Date(),
      };
      prismaMock.user.findUnique.mockResolvedValue(user);

      await expect(
        strategy.validate({ sub: 'u-1', role: Role.OWNER }),
      ).resolves.toEqual(user);
    });

    it('rejects payload without sub with 401 UNAUTHORIZED', async () => {
      await expect(
        strategy.validate({ sub: '', role: Role.OWNER }),
      ).rejects.toMatchObject({
        code: ErrorCode.UNAUTHORIZED,
        status: HttpStatus.UNAUTHORIZED,
      });
    });

    it('rejects non-existent user with 401 UNAUTHORIZED', async () => {
      prismaMock.user.findUnique.mockResolvedValue(null);

      await expect(
        strategy.validate({ sub: 'u-missing', role: Role.OWNER }),
      ).rejects.toMatchObject({
        code: ErrorCode.UNAUTHORIZED,
        status: HttpStatus.UNAUTHORIZED,
      });
    });

    it('rejects deactivated user with 403 USER_INACTIVE even with valid JWT', async () => {
      prismaMock.user.findUnique.mockResolvedValue({
        id: 'u-2',
        name: 'Kasir',
        email: 'kasir@bengkelku.id',
        role: Role.KASIR,
        isActive: false,
        createdAt: new Date(),
      });

      await expect(
        strategy.validate({ sub: 'u-2', role: Role.KASIR }),
      ).rejects.toMatchObject({
        code: ErrorCode.USER_INACTIVE,
        status: HttpStatus.FORBIDDEN,
      });
    });
  });

  describe('JwtAuthGuard & RolesGuard', () => {
    it('JwtAuthGuard allows @Public routes', () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue(true),
      } as unknown as Reflector;
      const guard = new JwtAuthGuard(reflector);
      const ctx = {
        getHandler: () => ({}),
        getClass: () => ({}),
      } as unknown as ExecutionContext;

      expect(guard.canActivate(ctx)).toBe(true);
    });

    it('JwtAuthGuard preserves AppException (403 USER_INACTIVE)', () => {
      const guard = new JwtAuthGuard({} as Reflector);
      const inactiveErr = new AppException(
        ErrorCode.USER_INACTIVE,
        'Akun pengguna tidak aktif',
        HttpStatus.FORBIDDEN,
      );

      expect(() => guard.handleRequest(inactiveErr, false)).toThrow(
        inactiveErr,
      );
    });

    it('JwtAuthGuard throws 401 UNAUTHORIZED when user is absent', () => {
      const guard = new JwtAuthGuard({} as Reflector);

      expect(() => guard.handleRequest(null, null)).toThrow(AppException);
      try {
        guard.handleRequest(null, null);
      } catch (e) {
        expect(e).toMatchObject({
          code: ErrorCode.UNAUTHORIZED,
          status: HttpStatus.UNAUTHORIZED,
        });
      }
    });

    it('RolesGuard blocks KASIR on OWNER-only routes with 403 FORBIDDEN', () => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue([Role.OWNER]),
      } as unknown as Reflector;
      const guard = new RolesGuard(reflector);

      const ctx = {
        getHandler: () => ({}),
        getClass: () => ({}),
        switchToHttp: () => ({
          getRequest: () => ({ user: { role: Role.KASIR } }),
        }),
      } as unknown as ExecutionContext;

      expect(() => guard.canActivate(ctx)).toThrow();
      try {
        guard.canActivate(ctx);
      } catch (e) {
        expect((e as { code: string }).code).toBe(ErrorCode.FORBIDDEN);
      }
    });
  });

  describe('auth.config helpers', () => {
    it('throws in production when JWT_SECRET is missing or blank', () => {
      const config = {
        get: jest.fn((key: string) =>
          key === 'NODE_ENV' ? 'production' : '   ',
        ),
      } as unknown as ConfigService;

      expect(() => getJwtSecret(config)).toThrow(/JWT_SECRET/);
    });

    it('returns trimmed JWT_SECRET and defaults JWT_EXPIRES_IN to 7d', () => {
      const config = {
        get: jest.fn((key: string) =>
          key === 'JWT_SECRET' ? '  super-secret  ' : undefined,
        ),
      } as unknown as ConfigService;

      expect(getJwtSecret(config)).toBe('super-secret');
      expect(getJwtExpiresIn(config)).toBe('7d');
    });
  });
});
