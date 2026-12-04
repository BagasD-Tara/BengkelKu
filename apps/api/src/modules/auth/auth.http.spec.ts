import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { ErrorCode } from '../../common/errors/error-codes';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ResponseInterceptor } from '../../common/interceptors/response.interceptor';
import { PrismaModule } from '../../prisma/prisma.module';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthModule } from './auth.module';

interface MockUserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  isActive: boolean;
  createdAt: Date;
}

describe('Auth HTTP flow (POST /api/auth/login & GET /api/auth/me)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let usersStore: Map<string, MockUserRecord>;
  let prismaMock: {
    user: {
      findUnique: jest.Mock;
    };
  };

  beforeAll(async () => {
    usersStore = new Map();
    prismaMock = {
      user: {
        findUnique: jest.fn(({ where, select }) => {
          let found: MockUserRecord | undefined;
          if (where.email) {
            found = Array.from(usersStore.values()).find(
              (u) => u.email === where.email,
            );
          } else if (where.id) {
            found = usersStore.get(where.id);
          }
          if (!found) return Promise.resolve(null);
          if (!select) return Promise.resolve({ ...found });

          const picked: Record<string, unknown> = {};
          for (const [key, enabled] of Object.entries(select)) {
            if (enabled) {
              picked[key] = found[key as keyof MockUserRecord];
            }
          }
          return Promise.resolve(picked);
        }),
      },
    };

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              JWT_SECRET: 'test-integration-jwt-secret-key',
              JWT_EXPIRES_IN: '7d',
              NODE_ENV: 'test',
            }),
          ],
        }),
        PrismaModule,
        AuthModule,
      ],
      providers: [
        {
          provide: APP_GUARD,
          useClass: JwtAuthGuard,
        },
        {
          provide: APP_GUARD,
          useClass: RolesGuard,
        },
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: {
          enableImplicitConversion: true,
        },
      }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    app.useGlobalInterceptors(new ResponseInterceptor());

    await app.init();
    jwtService = moduleRef.get(JwtService);
  });

  beforeEach(async () => {
    usersStore.clear();
    prismaMock.user.findUnique.mockClear();

    const ownerHash = await bcrypt.hash('OwnerPass123!', 10);
    const kasirHash = await bcrypt.hash('KasirPass123!', 10);

    usersStore.set('11111111-1111-4111-8111-111111111111', {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Owner Bengkel',
      email: 'owner@bengkelku.id',
      passwordHash: ownerHash,
      role: Role.OWNER,
      isActive: true,
      createdAt: new Date('2026-11-21T03:16:24.000Z'),
    });

    usersStore.set('22222222-2222-4222-8222-222222222222', {
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Kasir Nonaktif',
      email: 'inactive@bengkelku.id',
      passwordHash: kasirHash,
      role: Role.KASIR,
      isActive: false,
      createdAt: new Date('2026-11-21T03:20:00.000Z'),
    });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  describe('POST /api/auth/login', () => {
    it('returns 200 with { data: { accessToken, user } } for valid active user', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({
          email: '  OWNER@bengkelku.id ',
          password: 'OwnerPass123!',
        })
        .expect(200);

      expect(res.body.data).toBeDefined();
      expect(typeof res.body.data.accessToken).toBe('string');
      expect(res.body.data.user).toEqual({
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Owner Bengkel',
        email: 'owner@bengkelku.id',
        role: Role.OWNER,
        isActive: true,
        createdAt: '2026-11-21T03:16:24.000Z',
      });
      expect(res.body.data.user).not.toHaveProperty('passwordHash');

      const decoded = await jwtService.verifyAsync<{
        sub: string;
        role: Role;
      }>(res.body.data.accessToken);
      expect(decoded.sub).toBe('11111111-1111-4111-8111-111111111111');
      expect(decoded.role).toBe(Role.OWNER);
    });

    it('rejects invalid DTO payload with 400 VALIDATION_ERROR', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({
          email: 'bukan-email',
          password: '',
          extraField: 'forbidden',
        })
        .expect(400);

      expect(res.body).toMatchObject({
        code: ErrorCode.VALIDATION_ERROR,
      });
      expect(typeof res.body.message).toBe('string');
    });

    it('rejects wrong password with 401 INVALID_CREDENTIALS', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({
          email: 'owner@bengkelku.id',
          password: 'WrongPassword!',
        })
        .expect(401);

      expect(res.body).toEqual({
        message: 'Email atau kata sandi salah',
        code: ErrorCode.INVALID_CREDENTIALS,
      });
    });

    it('rejects inactive user with 403 USER_INACTIVE', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({
          email: 'inactive@bengkelku.id',
          password: 'KasirPass123!',
        })
        .expect(403);

      expect(res.body).toEqual({
        message: 'Akun pengguna tidak aktif',
        code: ErrorCode.USER_INACTIVE,
      });
    });
  });

  describe('GET /api/auth/me', () => {
    it('returns 200 with { data: user } for authenticated active user', async () => {
      const loginRes = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({
          email: 'owner@bengkelku.id',
          password: 'OwnerPass123!',
        })
        .expect(200);

      const token: string = loginRes.body.data.accessToken;

      const meRes = await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(meRes.body).toEqual({
        data: {
          id: '11111111-1111-4111-8111-111111111111',
          name: 'Owner Bengkel',
          email: 'owner@bengkelku.id',
          role: Role.OWNER,
          isActive: true,
          createdAt: '2026-11-21T03:16:24.000Z',
        },
      });
      expect(meRes.body.data).not.toHaveProperty('passwordHash');
    });

    it('rejects request without token with 401 UNAUTHORIZED', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/auth/me')
        .expect(401);

      expect(res.body).toEqual({
        message: 'Token tidak ada atau tidak valid',
        code: ErrorCode.UNAUTHORIZED,
      });
    });

    it('rejects tampered/invalid token with 401 UNAUTHORIZED', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', 'Bearer invalid.jwt.token')
        .expect(401);

      expect(res.body).toEqual({
        message: 'Token tidak ada atau tidak valid',
        code: ErrorCode.UNAUTHORIZED,
      });
    });

    it('rejects still-valid token immediately with 403 USER_INACTIVE after user is deactivated', async () => {
      const loginRes = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({
          email: 'owner@bengkelku.id',
          password: 'OwnerPass123!',
        })
        .expect(200);

      const token: string = loginRes.body.data.accessToken;

      // Deactivate user in DB while token is still valid
      const owner = usersStore.get('11111111-1111-4111-8111-111111111111')!;
      owner.isActive = false;

      const meRes = await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(403);

      expect(meRes.body).toEqual({
        message: 'Akun pengguna tidak aktif',
        code: ErrorCode.USER_INACTIVE,
      });
    });

    it('rejects valid token with 401 UNAUTHORIZED when user no longer exists in DB', async () => {
      const loginRes = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({
          email: 'owner@bengkelku.id',
          password: 'OwnerPass123!',
        })
        .expect(200);

      const token: string = loginRes.body.data.accessToken;
      usersStore.delete('11111111-1111-4111-8111-111111111111');

      const meRes = await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(401);

      expect(meRes.body).toEqual({
        message: 'Token tidak valid',
        code: ErrorCode.UNAUTHORIZED,
      });
    });
  });
});

