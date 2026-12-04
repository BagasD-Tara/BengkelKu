import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { ErrorCode } from '../../common/errors/error-codes';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ResponseInterceptor } from '../../common/interceptors/response.interceptor';
import { PrismaModule } from '../../prisma/prisma.module';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from './users.module';

interface MockUserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  isActive: boolean;
  createdAt: Date;
}

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const KASIR_ACTIVE_ID = '22222222-2222-4222-8222-222222222222';
const KASIR_INACTIVE_ID = '33333333-3333-4333-8333-333333333333';
const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999';

function pickFields(
  user: MockUserRecord,
  select?: Record<string, boolean>,
): Record<string, unknown> {
  if (!select) return { ...user };
  const result: Record<string, unknown> = {};
  for (const [key, enabled] of Object.entries(select)) {
    if (enabled) {
      result[key] = user[key as keyof MockUserRecord];
    }
  }
  return result;
}

describe('Users HTTP flow (GET/POST /api/users & PATCH /api/users/:id)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let usersStore: Map<string, MockUserRecord>;
  let ownerToken: string;
  let kasirToken: string;

  beforeAll(async () => {
    usersStore = new Map();

    const matchesWhere = (
      user: MockUserRecord,
      where?: {
        isActive?: boolean;
        OR?: Array<{
          name?: { contains: string };
          email?: { contains: string };
        }>;
      },
    ) => {
      if (!where) return true;
      if (where.isActive !== undefined && user.isActive !== where.isActive) {
        return false;
      }
      if (where.OR && where.OR.length > 0) {
        const matched = where.OR.some((clause) => {
          if (clause.name?.contains) {
            return user.name
              .toLowerCase()
              .includes(clause.name.contains.toLowerCase());
          }
          if (clause.email?.contains) {
            return user.email
              .toLowerCase()
              .includes(clause.email.contains.toLowerCase());
          }
          return false;
        });
        if (!matched) return false;
      }
      return true;
    };

    const prismaMock = {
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
          return Promise.resolve(pickFields(found, select));
        }),
        findMany: jest.fn(({ where, select, skip = 0, take = 20 }) => {
          const rows = Array.from(usersStore.values())
            .filter((u) => matchesWhere(u, where))
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
            .slice(skip, skip + take)
            .map((u) => pickFields(u, select));
          return Promise.resolve(rows);
        }),
        count: jest.fn(({ where }) => {
          const total = Array.from(usersStore.values()).filter((u) =>
            matchesWhere(u, where),
          ).length;
          return Promise.resolve(total);
        }),
        create: jest.fn(({ data, select }) => {
          const record: MockUserRecord = {
            id: randomUUID(),
            name: data.name,
            email: data.email,
            passwordHash: data.passwordHash,
            role: data.role,
            isActive: data.isActive ?? true,
            createdAt: new Date(),
          };
          usersStore.set(record.id, record);
          return Promise.resolve(pickFields(record, select));
        }),
        update: jest.fn(({ where, data, select }) => {
          const current = usersStore.get(where.id);
          if (!current) {
            return Promise.reject(new Error('Not found'));
          }
          const updated: MockUserRecord = {
            ...current,
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
            ...(data.passwordHash !== undefined
              ? { passwordHash: data.passwordHash }
              : {}),
          };
          usersStore.set(where.id, updated);
          return Promise.resolve(pickFields(updated, select));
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
              JWT_SECRET: 'test-users-http-jwt-secret',
              JWT_EXPIRES_IN: '7d',
              NODE_ENV: 'test',
            }),
          ],
        }),
        PrismaModule,
        AuthModule,
        UsersModule,
      ],
      providers: [
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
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
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    app.useGlobalInterceptors(new ResponseInterceptor());
    await app.init();

    jwtService = moduleRef.get(JwtService);
  });

  beforeEach(async () => {
    usersStore.clear();
    const hash = await bcrypt.hash('Password123!', 4);

    usersStore.set(OWNER_ID, {
      id: OWNER_ID,
      name: 'Owner Bengkel',
      email: 'owner@bengkelku.id',
      passwordHash: hash,
      role: Role.OWNER,
      isActive: true,
      createdAt: new Date('2026-11-21T03:00:00.000Z'),
    });

    usersStore.set(KASIR_ACTIVE_ID, {
      id: KASIR_ACTIVE_ID,
      name: 'Budi Kasir',
      email: 'budi@bengkelku.id',
      passwordHash: hash,
      role: Role.KASIR,
      isActive: true,
      createdAt: new Date('2026-11-21T03:10:00.000Z'),
    });

    usersStore.set(KASIR_INACTIVE_ID, {
      id: KASIR_INACTIVE_ID,
      name: 'Siti Nonaktif',
      email: 'siti@bengkelku.id',
      passwordHash: hash,
      role: Role.KASIR,
      isActive: false,
      createdAt: new Date('2026-11-21T03:20:00.000Z'),
    });

    ownerToken = await jwtService.signAsync({ sub: OWNER_ID, role: Role.OWNER });
    kasirToken = await jwtService.signAsync({
      sub: KASIR_ACTIVE_ID,
      role: Role.KASIR,
    });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  describe('GET /api/users', () => {
    it('returns paginated list for OWNER without passwordHash', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/users?page=1&limit=2')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);

      expect(res.body.meta).toEqual({
        page: 1,
        limit: 2,
        total: 3,
        totalPages: 2,
      });
      expect(res.body.data).toHaveLength(2);
      for (const user of res.body.data) {
        expect(user).not.toHaveProperty('passwordHash');
      }
    });

    it('filters accurately by isActive=false, isActive=true, and search', async () => {
      const inactiveRes = await request(app.getHttpServer())
        .get('/api/users?isActive=false')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);

      expect(inactiveRes.body.data).toHaveLength(1);
      expect(inactiveRes.body.data[0].id).toBe(KASIR_INACTIVE_ID);

      const activeRes = await request(app.getHttpServer())
        .get('/api/users?isActive=true&search=budi')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);

      expect(activeRes.body.data).toHaveLength(1);
      expect(activeRes.body.data[0].id).toBe(KASIR_ACTIVE_ID);
    });

    it('rejects invalid isActive query with 400 VALIDATION_ERROR', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/users?isActive=bukanboolean')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(400);

      expect(res.body).toMatchObject({ code: ErrorCode.VALIDATION_ERROR });
    });

    it('rejects KASIR with 403 FORBIDDEN', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/users')
        .set('Authorization', `Bearer ${kasirToken}`)
        .expect(403);

      expect(res.body).toEqual({
        message: 'Anda tidak memiliki akses untuk aksi ini',
        code: ErrorCode.FORBIDDEN,
      });
    });

    it('rejects unauthenticated request with 401 UNAUTHORIZED', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/users')
        .expect(401);

      expect(res.body).toMatchObject({ code: ErrorCode.UNAUTHORIZED });
    });
  });

  describe('POST /api/users', () => {
    it('creates KASIR account (201) without passwordHash and allows login', async () => {
      const createRes = await request(app.getHttpServer())
        .post('/api/users')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: '  Andi Wijaya  ',
          email: '  ANDI@bengkelku.id ',
          password: 'PasswordBaru123',
        })
        .expect(201);

      expect(createRes.body.data).toMatchObject({
        name: 'Andi Wijaya',
        email: 'andi@bengkelku.id',
        role: Role.KASIR,
        isActive: true,
      });
      expect(createRes.body.data).not.toHaveProperty('passwordHash');

      const loginRes = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({
          email: 'andi@bengkelku.id',
          password: 'PasswordBaru123',
        })
        .expect(200);

      expect(loginRes.body.data.user.role).toBe(Role.KASIR);
    });

    it('rejects client-supplied role field with 400 VALIDATION_ERROR', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/users')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Evil Owner',
          email: 'evil@bengkelku.id',
          password: 'Password123',
          role: Role.OWNER,
        })
        .expect(400);

      expect(res.body).toMatchObject({ code: ErrorCode.VALIDATION_ERROR });
    });

    it('rejects short password or whitespace-only name with 400 VALIDATION_ERROR', async () => {
      const shortPass = await request(app.getHttpServer())
        .post('/api/users')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Andi',
          email: 'andi@bengkelku.id',
          password: 'short',
        })
        .expect(400);
      expect(shortPass.body).toMatchObject({ code: ErrorCode.VALIDATION_ERROR });

      const blankName = await request(app.getHttpServer())
        .post('/api/users')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: '    ',
          email: 'andi@bengkelku.id',
          password: 'Password123',
        })
        .expect(400);
      expect(blankName.body).toMatchObject({ code: ErrorCode.VALIDATION_ERROR });
    });

    it('rejects duplicate email with 409 EMAIL_ALREADY_EXISTS', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/users')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Duplicate',
          email: 'BUDI@bengkelku.id',
          password: 'Password123',
        })
        .expect(409);

      expect(res.body).toEqual({
        message: 'Email sudah terdaftar',
        code: ErrorCode.EMAIL_ALREADY_EXISTS,
      });
    });

    it('rejects KASIR with 403 FORBIDDEN', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/users')
        .set('Authorization', `Bearer ${kasirToken}`)
        .send({
          name: 'Andi',
          email: 'andi@bengkelku.id',
          password: 'Password123',
        })
        .expect(403);

      expect(res.body).toMatchObject({ code: ErrorCode.FORBIDDEN });
    });
  });

  describe('PATCH /api/users/:id', () => {
    it('updates name, resets password, and deactivates KASIR (revoking existing token immediately)', async () => {
      // Reset password & update name first
      const patchRes = await request(app.getHttpServer())
        .patch(`/api/users/${KASIR_ACTIVE_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Budi Updated',
          password: 'ResetPassword123!',
        })
        .expect(200);

      expect(patchRes.body.data).toMatchObject({
        id: KASIR_ACTIVE_ID,
        name: 'Budi Updated',
        isActive: true,
      });
      expect(patchRes.body.data).not.toHaveProperty('passwordHash');

      // Login with new password succeeds
      await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({
          email: 'budi@bengkelku.id',
          password: 'ResetPassword123!',
        })
        .expect(200);

      // Deactivate KASIR
      const deactivateRes = await request(app.getHttpServer())
        .patch(`/api/users/${KASIR_ACTIVE_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ isActive: false })
        .expect(200);

      expect(deactivateRes.body.data.isActive).toBe(false);

      // Existing valid JWT for KASIR is immediately blocked with 403 USER_INACTIVE
      const meRes = await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${kasirToken}`)
        .expect(403);

      expect(meRes.body).toEqual({
        message: 'Akun pengguna tidak aktif',
        code: ErrorCode.USER_INACTIVE,
      });
    });

    it('rejects OWNER attempting to deactivate themselves with 403 FORBIDDEN', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/users/${OWNER_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ isActive: false })
        .expect(403);

      expect(res.body).toEqual({
        message: 'Owner tidak dapat menonaktifkan akun dirinya sendiri',
        code: ErrorCode.FORBIDDEN,
      });
    });

    it('rejects invalid UUID param with 400 VALIDATION_ERROR', async () => {
      const res = await request(app.getHttpServer())
        .patch('/api/users/not-a-uuid')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Budi' })
        .expect(400);

      expect(res.body).toMatchObject({ code: ErrorCode.VALIDATION_ERROR });
    });

    it('rejects non-existent user UUID with 404 NOT_FOUND', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/users/${UNKNOWN_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Tidak Ada' })
        .expect(404);

      expect(res.body).toEqual({
        message: 'Pegawai tidak ditemukan',
        code: ErrorCode.NOT_FOUND,
      });
    });

    it('rejects disallowed fields, blank name, or non-boolean isActive with 400 VALIDATION_ERROR', async () => {
      await request(app.getHttpServer())
        .patch(`/api/users/${KASIR_ACTIVE_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ role: Role.OWNER })
        .expect(400);

      await request(app.getHttpServer())
        .patch(`/api/users/${KASIR_ACTIVE_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ email: 'changed@bengkelku.id' })
        .expect(400);

      await request(app.getHttpServer())
        .patch(`/api/users/${KASIR_ACTIVE_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: '   ' })
        .expect(400);

      await request(app.getHttpServer())
        .patch(`/api/users/${KASIR_ACTIVE_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ isActive: 'false' })
        .expect(400);
    });

    it('rejects KASIR with 403 FORBIDDEN', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/users/${KASIR_INACTIVE_ID}`)
        .set('Authorization', `Bearer ${kasirToken}`)
        .send({ isActive: true })
        .expect(403);

      expect(res.body).toMatchObject({ code: ErrorCode.FORBIDDEN });
    });
  });
});

