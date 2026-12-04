import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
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
import { CategoriesModule } from './categories.module';

interface MockCategoryRecord {
  id: string;
  name: string;
  description: string | null;
}

interface MockProductRecord {
  id: string;
  categoryId: string;
  isActive: boolean;
}

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const KASIR_ID = '22222222-2222-4222-8222-222222222222';
const CAT_OLI_ID = '33333333-3333-4333-8333-333333333333';
const CAT_BAN_ID = '44444444-4444-4444-8444-444444444444';
const CAT_INACTIVE_PROD_ID = '55555555-5555-4555-8555-555555555555';
const CAT_UNUSED_ID = '66666666-6666-4666-8666-666666666666';
const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999';

function pickFields(
  record: MockCategoryRecord,
  select?: Record<string, boolean>,
): Record<string, unknown> {
  if (!select) return { ...record };
  const result: Record<string, unknown> = {};
  for (const [key, enabled] of Object.entries(select)) {
    if (enabled) {
      result[key] = record[key as keyof MockCategoryRecord];
    }
  }
  return result;
}

describe('Categories HTTP flow (GET/POST/PATCH/DELETE /api/categories)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let categoriesStore: Map<string, MockCategoryRecord>;
  let productsStore: MockProductRecord[];
  let ownerToken: string;
  let kasirToken: string;

  beforeAll(async () => {
    categoriesStore = new Map();
    productsStore = [];

    const usersById: Record<string, unknown> = {
      [OWNER_ID]: {
        id: OWNER_ID,
        name: 'Owner Bengkel',
        email: 'owner@bengkelku.id',
        role: Role.OWNER,
        isActive: true,
        createdAt: new Date('2026-11-21T03:00:00.000Z'),
      },
      [KASIR_ID]: {
        id: KASIR_ID,
        name: 'Budi Kasir',
        email: 'budi@bengkelku.id',
        role: Role.KASIR,
        isActive: true,
        createdAt: new Date('2026-11-21T03:10:00.000Z'),
      },
    };

    const prismaMock = {
      user: {
        findUnique: jest.fn(({ where }: { where: { id?: string } }) =>
          Promise.resolve(where.id ? (usersById[where.id] ?? null) : null),
        ),
      },
      category: {
        findMany: jest.fn(({ select }) => {
          const rows = Array.from(categoriesStore.values())
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((c) => pickFields(c, select));
          return Promise.resolve(rows);
        }),
        findUnique: jest.fn(({ where, select }) => {
          const found = categoriesStore.get(where.id);
          if (!found) return Promise.resolve(null);
          return Promise.resolve(pickFields(found, select));
        }),
        findFirst: jest.fn(({ where, select }) => {
          const found = Array.from(categoriesStore.values()).find((c) => {
            if (where?.id?.not && c.id === where.id.not) {
              return false;
            }
            if (where?.name?.equals) {
              const eq = where.name.equals;
              return where.name.mode === 'insensitive'
                ? c.name.toLowerCase() === eq.toLowerCase()
                : c.name === eq;
            }
            return false;
          });
          if (!found) return Promise.resolve(null);
          return Promise.resolve(pickFields(found, select));
        }),
        create: jest.fn(({ data, select }) => {
          const record: MockCategoryRecord = {
            id: randomUUID(),
            name: data.name,
            description: data.description ?? null,
          };
          categoriesStore.set(record.id, record);
          return Promise.resolve(pickFields(record, select));
        }),
        update: jest.fn(({ where, data, select }) => {
          const current = categoriesStore.get(where.id);
          if (!current) {
            return Promise.reject(new Error('Not found'));
          }
          const updated: MockCategoryRecord = {
            ...current,
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.description !== undefined
              ? { description: data.description }
              : {}),
          };
          categoriesStore.set(where.id, updated);
          return Promise.resolve(pickFields(updated, select));
        }),
        delete: jest.fn(({ where }) => {
          const current = categoriesStore.get(where.id);
          if (!current) {
            return Promise.reject(new Error('Not found'));
          }
          categoriesStore.delete(where.id);
          return Promise.resolve(current);
        }),
      },
      product: {
        count: jest.fn(({ where }) => {
          const total = productsStore.filter((p) => {
            if (where?.categoryId && p.categoryId !== where.categoryId) {
              return false;
            }
            if (where?.isActive !== undefined && p.isActive !== where.isActive) {
              return false;
            }
            return true;
          }).length;
          return Promise.resolve(total);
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
              JWT_SECRET: 'test-categories-http-jwt-secret',
              JWT_EXPIRES_IN: '7d',
              NODE_ENV: 'test',
            }),
          ],
        }),
        PrismaModule,
        AuthModule,
        CategoriesModule,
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
    categoriesStore.clear();
    categoriesStore.set(CAT_OLI_ID, {
      id: CAT_OLI_ID,
      name: 'Oli & Pelumas',
      description: 'Oli mesin dan gardan',
    });
    categoriesStore.set(CAT_BAN_ID, {
      id: CAT_BAN_ID,
      name: 'Ban',
      description: 'Ban luar dan dalam',
    });
    categoriesStore.set(CAT_INACTIVE_PROD_ID, {
      id: CAT_INACTIVE_PROD_ID,
      name: 'Kelistrikan',
      description: null,
    });
    categoriesStore.set(CAT_UNUSED_ID, {
      id: CAT_UNUSED_ID,
      name: 'Aksesori',
      description: 'Aksesori motor',
    });

    productsStore = [
      { id: 'prod-active-1', categoryId: CAT_OLI_ID, isActive: true },
      {
        id: 'prod-inactive-1',
        categoryId: CAT_INACTIVE_PROD_ID,
        isActive: false,
      },
    ];

    ownerToken = await jwtService.signAsync({ sub: OWNER_ID, role: Role.OWNER });
    kasirToken = await jwtService.signAsync({ sub: KASIR_ID, role: Role.KASIR });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  describe('GET /api/categories', () => {
    it('returns alphabetically sorted categories for OWNER and KASIR', async () => {
      const ownerRes = await request(app.getHttpServer())
        .get('/api/categories')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);

      expect(ownerRes.body).toEqual({
        data: [
          {
            id: CAT_UNUSED_ID,
            name: 'Aksesori',
            description: 'Aksesori motor',
          },
          { id: CAT_BAN_ID, name: 'Ban', description: 'Ban luar dan dalam' },
          { id: CAT_INACTIVE_PROD_ID, name: 'Kelistrikan', description: null },
          {
            id: CAT_OLI_ID,
            name: 'Oli & Pelumas',
            description: 'Oli mesin dan gardan',
          },
        ],
      });

      const kasirRes = await request(app.getHttpServer())
        .get('/api/categories')
        .set('Authorization', `Bearer ${kasirToken}`)
        .expect(200);

      expect(kasirRes.body.data).toHaveLength(4);
    });

    it('rejects unauthenticated request with 401 UNAUTHORIZED', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/categories')
        .expect(401);

      expect(res.body).toMatchObject({ code: ErrorCode.UNAUTHORIZED });
    });
  });

  describe('POST /api/categories', () => {
    it('creates category (201) for OWNER with trimmed name and description', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/categories')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: '  Filter Udara  ',
          description: '  Saringan udara dan oli  ',
        })
        .expect(201);

      expect(res.body.data).toMatchObject({
        name: 'Filter Udara',
        description: 'Saringan udara dan oli',
      });
      expect(typeof res.body.data.id).toBe('string');
    });

    it('stores null description when omitted or whitespace-only', async () => {
      const omittedRes = await request(app.getHttpServer())
        .post('/api/categories')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Rem' })
        .expect(201);

      expect(omittedRes.body.data.description).toBeNull();

      const blankDescRes = await request(app.getHttpServer())
        .post('/api/categories')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Busi', description: '   ' })
        .expect(201);

      expect(blankDescRes.body.data.description).toBeNull();
    });

    it('rejects duplicate category name (case-insensitive) with 409 CATEGORY_NAME_EXISTS', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/categories')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: '  ban  ' })
        .expect(409);

      expect(res.body).toEqual({
        message: 'Nama kategori sudah terdaftar',
        code: ErrorCode.CATEGORY_NAME_EXISTS,
      });
    });

    it('rejects blank name, name > 100 chars, or extra fields with 400 VALIDATION_ERROR', async () => {
      const blankRes = await request(app.getHttpServer())
        .post('/api/categories')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: '    ' })
        .expect(400);
      expect(blankRes.body).toMatchObject({ code: ErrorCode.VALIDATION_ERROR });

      const longNameRes = await request(app.getHttpServer())
        .post('/api/categories')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'A'.repeat(101) })
        .expect(400);
      expect(longNameRes.body).toMatchObject({
        code: ErrorCode.VALIDATION_ERROR,
      });

      const extraFieldRes = await request(app.getHttpServer())
        .post('/api/categories')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Valid', unknownField: true })
        .expect(400);
      expect(extraFieldRes.body).toMatchObject({
        code: ErrorCode.VALIDATION_ERROR,
      });
    });

    it('rejects KASIR with 403 FORBIDDEN', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/categories')
        .set('Authorization', `Bearer ${kasirToken}`)
        .send({ name: 'Filter' })
        .expect(403);

      expect(res.body).toEqual({
        message: 'Anda tidak memiliki akses untuk aksi ini',
        code: ErrorCode.FORBIDDEN,
      });
    });
  });

  describe('PATCH /api/categories/:id', () => {
    it('updates category name (including own case change) and description for OWNER', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/categories/${CAT_BAN_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: '  BAN MOTOR  ',
          description: '  Ban tubeless dan biasa  ',
        })
        .expect(200);

      expect(res.body).toEqual({
        data: {
          id: CAT_BAN_ID,
          name: 'BAN MOTOR',
          description: 'Ban tubeless dan biasa',
        },
      });
    });

    it('allows clearing description with null or whitespace string', async () => {
      const clearWithNull = await request(app.getHttpServer())
        .patch(`/api/categories/${CAT_BAN_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ description: null })
        .expect(200);

      expect(clearWithNull.body.data.description).toBeNull();

      const clearWithBlank = await request(app.getHttpServer())
        .patch(`/api/categories/${CAT_OLI_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ description: '   ' })
        .expect(200);

      expect(clearWithBlank.body.data.description).toBeNull();
    });

    it('rejects renaming to another existing category name with 409 CATEGORY_NAME_EXISTS', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/categories/${CAT_BAN_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'oli & pelumas' })
        .expect(409);

      expect(res.body).toEqual({
        message: 'Nama kategori sudah terdaftar',
        code: ErrorCode.CATEGORY_NAME_EXISTS,
      });
    });

    it('rejects non-existent category UUID with 404 NOT_FOUND', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/categories/${UNKNOWN_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Baru' })
        .expect(404);

      expect(res.body).toEqual({
        message: 'Kategori tidak ditemukan',
        code: ErrorCode.NOT_FOUND,
      });
    });

    it('rejects invalid UUID, whitespace-only name, or extra fields with 400 VALIDATION_ERROR', async () => {
      const badUuid = await request(app.getHttpServer())
        .patch('/api/categories/not-a-uuid')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Valid' })
        .expect(400);
      expect(badUuid.body).toMatchObject({ code: ErrorCode.VALIDATION_ERROR });

      const blankName = await request(app.getHttpServer())
        .patch(`/api/categories/${CAT_BAN_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: '   ' })
        .expect(400);
      expect(blankName.body).toMatchObject({
        code: ErrorCode.VALIDATION_ERROR,
      });

      const extraField = await request(app.getHttpServer())
        .patch(`/api/categories/${CAT_BAN_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Ban Baru', id: UNKNOWN_ID })
        .expect(400);
      expect(extraField.body).toMatchObject({
        code: ErrorCode.VALIDATION_ERROR,
      });
    });

    it('rejects KASIR with 403 FORBIDDEN', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/categories/${CAT_BAN_ID}`)
        .set('Authorization', `Bearer ${kasirToken}`)
        .send({ name: 'Ban Baru' })
        .expect(403);

      expect(res.body).toMatchObject({ code: ErrorCode.FORBIDDEN });
    });
  });

  describe('DELETE /api/categories/:id', () => {
    it('deletes unused category (200) for OWNER and removes it from list', async () => {
      const deleteRes = await request(app.getHttpServer())
        .delete(`/api/categories/${CAT_UNUSED_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);

      expect(deleteRes.body).toEqual({
        data: { id: CAT_UNUSED_ID, deleted: true },
      });

      const listRes = await request(app.getHttpServer())
        .get('/api/categories')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);

      expect(
        listRes.body.data.find((c: { id: string }) => c.id === CAT_UNUSED_ID),
      ).toBeUndefined();
    });

    it('rejects deleting category used by an active product with 409 CATEGORY_IN_USE', async () => {
      const res = await request(app.getHttpServer())
        .delete(`/api/categories/${CAT_OLI_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(409);

      expect(res.body).toEqual({
        message:
          'Kategori tidak dapat dihapus karena masih digunakan oleh barang',
        code: ErrorCode.CATEGORY_IN_USE,
      });
      expect(categoriesStore.has(CAT_OLI_ID)).toBe(true);
    });

    it('rejects deleting category used by an inactive product with 409 CATEGORY_IN_USE', async () => {
      const res = await request(app.getHttpServer())
        .delete(`/api/categories/${CAT_INACTIVE_PROD_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(409);

      expect(res.body).toEqual({
        message:
          'Kategori tidak dapat dihapus karena masih digunakan oleh barang',
        code: ErrorCode.CATEGORY_IN_USE,
      });
      expect(categoriesStore.has(CAT_INACTIVE_PROD_ID)).toBe(true);
    });

    it('rejects non-existent category UUID with 404 NOT_FOUND', async () => {
      const res = await request(app.getHttpServer())
        .delete(`/api/categories/${UNKNOWN_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(404);

      expect(res.body).toEqual({
        message: 'Kategori tidak ditemukan',
        code: ErrorCode.NOT_FOUND,
      });
    });

    it('rejects invalid UUID param with 400 VALIDATION_ERROR', async () => {
      const res = await request(app.getHttpServer())
        .delete('/api/categories/not-a-uuid')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(400);

      expect(res.body).toMatchObject({ code: ErrorCode.VALIDATION_ERROR });
    });

    it('rejects KASIR with 403 FORBIDDEN', async () => {
      const res = await request(app.getHttpServer())
        .delete(`/api/categories/${CAT_UNUSED_ID}`)
        .set('Authorization', `Bearer ${kasirToken}`)
        .expect(403);

      expect(res.body).toMatchObject({ code: ErrorCode.FORBIDDEN });
    });

    it('rejects unauthenticated request with 401 UNAUTHORIZED', async () => {
      const res = await request(app.getHttpServer())
        .delete(`/api/categories/${CAT_UNUSED_ID}`)
        .expect(401);

      expect(res.body).toMatchObject({ code: ErrorCode.UNAUTHORIZED });
    });
  });
});
