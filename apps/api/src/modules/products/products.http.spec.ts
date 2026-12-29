import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { MovementType, Role } from '@prisma/client';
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
import { ProductsModule } from './products.module';

interface MockCategoryRecord {
  id: string;
  name: string;
}

interface MockProductRecord {
  id: string;
  code: string;
  name: string;
  categoryId: string;
  brand: string | null;
  purchasePrice: number;
  sellingPrice: number;
  stockQuantity: number;
  minimumStock: number;
  unit: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

interface MockStockMovementRecord {
  id: string;
  productId: string;
  userId: string;
  movementType: MovementType;
  quantityChange: number;
  stockAfter: number;
  unitCost: number | null;
  notes: string | null;
  createdAt: Date;
}

const MINIMUM_STOCK_FIELD_REF = Symbol('product.fields.minimumStock');

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const KASIR_ID = '22222222-2222-4222-8222-222222222222';
const CAT_OLI_ID = '33333333-3333-4333-8333-333333333333';
const CAT_BAN_ID = '44444444-4444-4444-8444-444444444444';
const PROD_AVAILABLE_ID = '55555555-5555-4555-8555-555555555555';
const PROD_LOW_ID = '66666666-6666-4666-8666-666666666666';
const PROD_OUT_ID = '77777777-7777-4777-8777-777777777777';
const PROD_INACTIVE_ID = '88888888-8888-4888-8888-888888888888';
const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999';

function resolveComparableValue(
  record: MockProductRecord,
  val: unknown,
): number {
  if (val === MINIMUM_STOCK_FIELD_REF) {
    return record.minimumStock;
  }
  return val as number;
}

function matchesStockFilter(
  record: MockProductRecord,
  cond: unknown,
): boolean {
  if (typeof cond === 'number') {
    return record.stockQuantity === cond;
  }
  if (cond && typeof cond === 'object') {
    const filter = cond as Record<string, unknown>;
    if (
      filter.gt !== undefined &&
      !(record.stockQuantity > resolveComparableValue(record, filter.gt))
    ) {
      return false;
    }
    if (
      filter.gte !== undefined &&
      !(record.stockQuantity >= resolveComparableValue(record, filter.gte))
    ) {
      return false;
    }
    if (
      filter.lte !== undefined &&
      !(record.stockQuantity <= resolveComparableValue(record, filter.lte))
    ) {
      return false;
    }
    if (
      filter.lt !== undefined &&
      !(record.stockQuantity < resolveComparableValue(record, filter.lt))
    ) {
      return false;
    }
  }
  return true;
}

function matchesWhere(
  record: MockProductRecord,
  where?: Record<string, unknown>,
): boolean {
  if (!where) return true;

  if (where.id && typeof where.id === 'object') {
    const idCond = where.id as { not?: string };
    if (idCond.not && record.id === idCond.not) return false;
  } else if (typeof where.id === 'string' && record.id !== where.id) {
    return false;
  }

  if (where.isActive !== undefined && record.isActive !== where.isActive) {
    return false;
  }

  if (where.categoryId !== undefined && record.categoryId !== where.categoryId) {
    return false;
  }

  if (where.code && typeof where.code === 'object') {
    const codeCond = where.code as { equals?: string; mode?: string };
    if (codeCond.equals !== undefined) {
      const matched =
        codeCond.mode === 'insensitive'
          ? record.code.toLowerCase() === codeCond.equals.toLowerCase()
          : record.code === codeCond.equals;
      if (!matched) return false;
    }
  }

  if (
    where.stockQuantity !== undefined &&
    !matchesStockFilter(record, where.stockQuantity)
  ) {
    return false;
  }

  if (Array.isArray(where.OR)) {
    const matchedOr = where.OR.some((clause: Record<string, unknown>) => {
      if (clause.name && typeof clause.name === 'object') {
        const nameCond = clause.name as { contains?: string };
        if (nameCond.contains) {
          return record.name
            .toLowerCase()
            .includes(nameCond.contains.toLowerCase());
        }
      }
      if (clause.code && typeof clause.code === 'object') {
        const codeCond = clause.code as { contains?: string };
        if (codeCond.contains) {
          return record.code
            .toLowerCase()
            .includes(codeCond.contains.toLowerCase());
        }
      }
      return false;
    });
    if (!matchedOr) return false;
  }

  if (Array.isArray(where.AND)) {
    const matchedAnd = where.AND.every((clause: Record<string, unknown>) =>
      matchesWhere(record, clause),
    );
    if (!matchedAnd) return false;
  }

  return true;
}

describe('Products HTTP flow (/api/products)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let categoriesStore: Map<string, MockCategoryRecord>;
  let productsStore: Map<string, MockProductRecord>;
  let movementsStore: MockStockMovementRecord[];
  let ownerToken: string;
  let kasirToken: string;

  const projectProduct = (
    record: MockProductRecord,
    select?: Record<string, unknown>,
  ) => {
    const cat = categoriesStore.get(record.categoryId) ?? {
      id: record.categoryId,
      name: 'Unknown',
    };
    const full = { ...record, category: { id: cat.id, name: cat.name } };
    if (!select) return full;
    const out: Record<string, unknown> = {};
    for (const [key, enabled] of Object.entries(select)) {
      if (enabled) {
        out[key] = full[key as keyof typeof full];
      }
    }
    return out;
  };

  beforeAll(async () => {
    categoriesStore = new Map();
    productsStore = new Map();
    movementsStore = [];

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

    const productDelegate = {
      fields: {
        minimumStock: MINIMUM_STOCK_FIELD_REF,
      },
      findMany: jest.fn(({ where, select, orderBy, skip = 0, take = 20 }) => {
        const filtered = Array.from(productsStore.values()).filter((p) =>
          matchesWhere(p, where),
        );
        const orderList = Array.isArray(orderBy)
          ? orderBy
          : orderBy
            ? [orderBy]
            : [];
        filtered.sort((a, b) => {
          for (const rule of orderList) {
            if (rule.stockQuantity) {
              const diff = a.stockQuantity - b.stockQuantity;
              if (diff !== 0) {
                return rule.stockQuantity === 'asc' ? diff : -diff;
              }
            }
            if (rule.name) {
              const diff = a.name.localeCompare(b.name);
              if (diff !== 0) {
                return rule.name === 'asc' ? diff : -diff;
              }
            }
          }
          return 0;
        });
        return Promise.resolve(
          filtered.slice(skip, skip + take).map((p) => projectProduct(p, select)),
        );
      }),
      count: jest.fn(({ where }) => {
        const total = Array.from(productsStore.values()).filter((p) =>
          matchesWhere(p, where),
        ).length;
        return Promise.resolve(total);
      }),
      findUnique: jest.fn(({ where, select }) => {
        const found = productsStore.get(where.id);
        if (!found) return Promise.resolve(null);
        return Promise.resolve(projectProduct(found, select));
      }),
      findUniqueOrThrow: jest.fn(({ where, select }) => {
        const found = productsStore.get(where.id);
        if (!found) return Promise.reject(new Error('Not found'));
        return Promise.resolve(projectProduct(found, select));
      }),
      findFirst: jest.fn(({ where, select }) => {
        const found = Array.from(productsStore.values()).find((p) =>
          matchesWhere(p, where),
        );
        if (!found) return Promise.resolve(null);
        return Promise.resolve(projectProduct(found, select));
      }),
      create: jest.fn(({ data, select }) => {
        const now = new Date();
        const record: MockProductRecord = {
          id: randomUUID(),
          code: data.code,
          name: data.name,
          categoryId: data.categoryId,
          brand: data.brand ?? null,
          purchasePrice: data.purchasePrice,
          sellingPrice: data.sellingPrice,
          stockQuantity: data.stockQuantity ?? 0,
          minimumStock: data.minimumStock ?? 0,
          unit: data.unit,
          isActive: data.isActive ?? true,
          createdAt: now,
          updatedAt: now,
        };
        productsStore.set(record.id, record);
        return Promise.resolve(projectProduct(record, select));
      }),
      update: jest.fn(({ where, data, select }) => {
        const current = productsStore.get(where.id);
        if (!current) return Promise.reject(new Error('Not found'));
        const nextStock =
          data.stockQuantity && typeof data.stockQuantity === 'object'
            ? current.stockQuantity + (data.stockQuantity.increment ?? 0)
            : typeof data.stockQuantity === 'number'
              ? data.stockQuantity
              : current.stockQuantity;
        const updated: MockProductRecord = {
          ...current,
          ...(data.code !== undefined ? { code: data.code } : {}),
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.categoryId !== undefined
            ? { categoryId: data.categoryId }
            : {}),
          ...(data.brand !== undefined ? { brand: data.brand } : {}),
          ...(data.purchasePrice !== undefined
            ? { purchasePrice: data.purchasePrice }
            : {}),
          ...(data.sellingPrice !== undefined
            ? { sellingPrice: data.sellingPrice }
            : {}),
          ...(data.unit !== undefined ? { unit: data.unit } : {}),
          ...(data.minimumStock !== undefined
            ? { minimumStock: data.minimumStock }
            : {}),
          ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
          stockQuantity: nextStock,
          updatedAt: new Date(),
        };
        productsStore.set(where.id, updated);
        return Promise.resolve(projectProduct(updated, select));
      }),
    };

    const stockMovementDelegate = {
      create: jest.fn(({ data }) => {
        const record: MockStockMovementRecord = {
          id: randomUUID(),
          productId: data.productId,
          userId: data.userId,
          movementType: data.movementType,
          quantityChange: data.quantityChange,
          stockAfter: data.stockAfter,
          unitCost: data.unitCost ?? null,
          notes: data.notes ?? null,
          createdAt: new Date(),
        };
        movementsStore.push(record);
        return Promise.resolve(record);
      }),
    };

    const prismaMock = {
      user: {
        findUnique: jest.fn(({ where }: { where: { id?: string } }) =>
          Promise.resolve(where.id ? (usersById[where.id] ?? null) : null),
        ),
      },
      category: {
        findUnique: jest.fn(({ where }: { where: { id: string } }) =>
          Promise.resolve(categoriesStore.get(where.id) ?? null),
        ),
      },
      product: productDelegate,
      stockMovement: stockMovementDelegate,
      $transaction: jest.fn(
        (cb: (tx: { product: typeof productDelegate; stockMovement: typeof stockMovementDelegate }) => Promise<unknown>) =>
          cb({
            product: productDelegate,
            stockMovement: stockMovementDelegate,
          }),
      ),
    };

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              JWT_SECRET: 'test-products-http-jwt-secret',
              JWT_EXPIRES_IN: '7d',
              NODE_ENV: 'test',
            }),
          ],
        }),
        PrismaModule,
        AuthModule,
        ProductsModule,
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
    productsStore.clear();
    movementsStore = [];

    categoriesStore.set(CAT_OLI_ID, { id: CAT_OLI_ID, name: 'Oli & Pelumas' });
    categoriesStore.set(CAT_BAN_ID, { id: CAT_BAN_ID, name: 'Ban' });

    const baseDate = new Date('2026-11-21T03:00:00.000Z');
    productsStore.set(PROD_AVAILABLE_ID, {
      id: PROD_AVAILABLE_ID,
      code: 'OLI-001',
      name: 'Oli Mesin Yamalube 1L',
      categoryId: CAT_OLI_ID,
      brand: 'Yamalube',
      purchasePrice: 35000,
      sellingPrice: 45000,
      stockQuantity: 15,
      minimumStock: 5,
      unit: 'botol',
      isActive: true,
      createdAt: baseDate,
      updatedAt: baseDate,
    });
    productsStore.set(PROD_LOW_ID, {
      id: PROD_LOW_ID,
      code: 'BAN-001',
      name: 'Ban Luar Tubeless 90/90',
      categoryId: CAT_BAN_ID,
      brand: 'IRC',
      purchasePrice: 180000,
      sellingPrice: 225000,
      stockQuantity: 3,
      minimumStock: 5,
      unit: 'pcs',
      isActive: true,
      createdAt: baseDate,
      updatedAt: baseDate,
    });
    productsStore.set(PROD_OUT_ID, {
      id: PROD_OUT_ID,
      code: 'OLI-002',
      name: 'Oli Gardan 120ml',
      categoryId: CAT_OLI_ID,
      brand: 'AHM',
      purchasePrice: 12000,
      sellingPrice: 18000,
      stockQuantity: 0,
      minimumStock: 4,
      unit: 'botol',
      isActive: true,
      createdAt: baseDate,
      updatedAt: baseDate,
    });
    productsStore.set(PROD_INACTIVE_ID, {
      id: PROD_INACTIVE_ID,
      code: 'BAN-OLD',
      name: 'Ban Lama Nonaktif',
      categoryId: CAT_BAN_ID,
      brand: null,
      purchasePrice: 100000,
      sellingPrice: 130000,
      stockQuantity: 0,
      minimumStock: 2,
      unit: 'pcs',
      isActive: false,
      createdAt: baseDate,
      updatedAt: baseDate,
    });

    ownerToken = await jwtService.signAsync({ sub: OWNER_ID, role: Role.OWNER });
    kasirToken = await jwtService.signAsync({ sub: KASIR_ID, role: Role.KASIR });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  describe('GET /api/products', () => {
    it('returns active products by default with pagination and hides purchasePrice for KASIR', async () => {
      const ownerRes = await request(app.getHttpServer())
        .get('/api/products?page=1&limit=2')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);

      expect(ownerRes.body.meta).toEqual({
        page: 1,
        limit: 2,
        total: 3,
        totalPages: 2,
      });
      expect(ownerRes.body.data).toHaveLength(2);
      expect(ownerRes.body.data[0]).toHaveProperty('purchasePrice');
      expect(ownerRes.body.data[0]).toHaveProperty('stockStatus');
      expect(
        ownerRes.body.data.every((p: { isActive: boolean }) => p.isActive),
      ).toBe(true);

      const kasirRes = await request(app.getHttpServer())
        .get('/api/products')
        .set('Authorization', `Bearer ${kasirToken}`)
        .expect(200);

      expect(kasirRes.body.data).toHaveLength(3);
      for (const product of kasirRes.body.data) {
        expect(product).not.toHaveProperty('purchasePrice');
      }
    });

    it('supports search by name or code (case-insensitive)', async () => {
      const byName = await request(app.getHttpServer())
        .get('/api/products?search=yamalube')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);

      expect(byName.body.data.map((p: { id: string }) => p.id)).toEqual([
        PROD_AVAILABLE_ID,
      ]);

      const byCode = await request(app.getHttpServer())
        .get('/api/products?search=ban-001')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);

      expect(byCode.body.data.map((p: { id: string }) => p.id)).toEqual([
        PROD_LOW_ID,
      ]);
    });

    it('filters by categoryId, isActive=false, and stockStatus (OUT, LOW, AVAILABLE, ALL)', async () => {
      const byCategory = await request(app.getHttpServer())
        .get(`/api/products?categoryId=${CAT_OLI_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(byCategory.body.data.map((p: { id: string }) => p.id)).toEqual([
        PROD_OUT_ID,
        PROD_AVAILABLE_ID,
      ]);

      const inactiveRes = await request(app.getHttpServer())
        .get('/api/products?isActive=false')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(inactiveRes.body.data.map((p: { id: string }) => p.id)).toEqual([
        PROD_INACTIVE_ID,
      ]);

      const outRes = await request(app.getHttpServer())
        .get('/api/products?stockStatus=OUT')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(outRes.body.data.map((p: { id: string }) => p.id)).toEqual([
        PROD_OUT_ID,
      ]);
      expect(outRes.body.data[0].stockStatus).toBe('HABIS');

      const lowRes = await request(app.getHttpServer())
        .get('/api/products?stockStatus=LOW')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(lowRes.body.data.map((p: { id: string }) => p.id)).toEqual([
        PROD_LOW_ID,
      ]);
      expect(lowRes.body.data[0].stockStatus).toBe('MENIPIS');

      const availRes = await request(app.getHttpServer())
        .get('/api/products?stockStatus=AVAILABLE')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(availRes.body.data.map((p: { id: string }) => p.id)).toEqual([
        PROD_AVAILABLE_ID,
      ]);
      expect(availRes.body.data[0].stockStatus).toBe('TERSEDIA');

      const allRes = await request(app.getHttpServer())
        .get('/api/products?stockStatus=ALL')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(allRes.body.data).toHaveLength(3);

      const combinedRes = await request(app.getHttpServer())
        .get(
          `/api/products?search=oli&categoryId=${CAT_OLI_ID}&stockStatus=OUT&page=1&limit=5`,
        )
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(combinedRes.body.data.map((p: { id: string }) => p.id)).toEqual([
        PROD_OUT_ID,
      ]);
      expect(combinedRes.body.meta).toEqual({
        page: 1,
        limit: 5,
        total: 1,
        totalPages: 1,
      });
    });

    it('rejects invalid query params with 400 VALIDATION_ERROR and unauthenticated with 401', async () => {
      await request(app.getHttpServer())
        .get('/api/products?isActive=bukanboolean')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(400);

      await request(app.getHttpServer())
        .get('/api/products?stockStatus=UNKNOWN')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(400);

      await request(app.getHttpServer())
        .get('/api/products?categoryId=not-a-uuid')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(400);

      await request(app.getHttpServer())
        .get('/api/products?limit=101')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(400);

      const unauth = await request(app.getHttpServer())
        .get('/api/products')
        .expect(401);
      expect(unauth.body).toMatchObject({ code: ErrorCode.UNAUTHORIZED });
    });
  });

  describe('GET /api/products/low-stock', () => {
    it('routes before :id, returns only active LOW/OUT sorted by stockQuantity ASC, and omits purchasePrice for KASIR', async () => {
      const ownerRes = await request(app.getHttpServer())
        .get('/api/products/low-stock?page=1&limit=10')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);

      expect(ownerRes.body.meta).toEqual({
        page: 1,
        limit: 10,
        total: 2,
        totalPages: 1,
      });
      expect(ownerRes.body.data.map((p: { id: string }) => p.id)).toEqual([
        PROD_OUT_ID,
        PROD_LOW_ID,
      ]);
      expect(
        ownerRes.body.data.map((p: { stockStatus: string }) => p.stockStatus),
      ).toEqual(['HABIS', 'MENIPIS']);
      expect(ownerRes.body.data[0]).toHaveProperty('purchasePrice', 12000);

      const kasirRes = await request(app.getHttpServer())
        .get('/api/products/low-stock')
        .set('Authorization', `Bearer ${kasirToken}`)
        .expect(200);

      expect(kasirRes.body.data).toHaveLength(2);
      for (const item of kasirRes.body.data) {
        expect(item).not.toHaveProperty('purchasePrice');
      }

      const page2Res = await request(app.getHttpServer())
        .get('/api/products/low-stock?page=2&limit=1')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(page2Res.body.meta).toEqual({
        page: 2,
        limit: 1,
        total: 2,
        totalPages: 2,
      });
      expect(page2Res.body.data.map((p: { id: string }) => p.id)).toEqual([
        PROD_LOW_ID,
      ]);
    });
  });

  describe('GET /api/products/:id', () => {
    it('returns product detail with role-appropriate fields', async () => {
      const ownerRes = await request(app.getHttpServer())
        .get(`/api/products/${PROD_AVAILABLE_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(ownerRes.body.data).toMatchObject({
        id: PROD_AVAILABLE_ID,
        code: 'OLI-001',
        purchasePrice: 35000,
        stockStatus: 'TERSEDIA',
      });

      const kasirRes = await request(app.getHttpServer())
        .get(`/api/products/${PROD_AVAILABLE_ID}`)
        .set('Authorization', `Bearer ${kasirToken}`)
        .expect(200);
      expect(kasirRes.body.data).not.toHaveProperty('purchasePrice');
    });

    it('rejects invalid UUID (400) and unknown UUID (404)', async () => {
      const badUuid = await request(app.getHttpServer())
        .get('/api/products/not-a-uuid')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(400);
      expect(badUuid.body).toMatchObject({ code: ErrorCode.VALIDATION_ERROR });

      const missing = await request(app.getHttpServer())
        .get(`/api/products/${UNKNOWN_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(404);
      expect(missing.body).toEqual({
        message: 'Barang tidak ditemukan',
        code: ErrorCode.NOT_FOUND,
      });
    });
  });

  describe('POST /api/products', () => {
    it('creates product (201) for OWNER and records initialStock movement MASUK', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/products')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          code: '  OLI-099  ',
          name: '  Oli Enduro Racing 1L  ',
          categoryId: CAT_OLI_ID,
          brand: '  Pertamina  ',
          purchasePrice: 40000,
          sellingPrice: 52000,
          unit: '  botol  ',
          minimumStock: 4,
          initialStock: 12,
        })
        .expect(201);

      expect(res.body.data).toMatchObject({
        code: 'OLI-099',
        name: 'Oli Enduro Racing 1L',
        brand: 'Pertamina',
        purchasePrice: 40000,
        sellingPrice: 52000,
        unit: 'botol',
        minimumStock: 4,
        stockQuantity: 12,
        stockStatus: 'TERSEDIA',
        isActive: true,
      });
      expect(movementsStore).toHaveLength(1);
      expect(movementsStore[0]).toMatchObject({
        productId: res.body.data.id,
        userId: OWNER_ID,
        movementType: MovementType.MASUK,
        quantityChange: 12,
        stockAfter: 12,
        unitCost: 40000,
        notes: 'Stok awal',
      });
    });

    it('rejects duplicate code (case-insensitive) with 409 CODE_ALREADY_EXISTS', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/products')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          code: '  oli-001  ',
          name: 'Oli Duplikat',
          categoryId: CAT_OLI_ID,
          purchasePrice: 30000,
          sellingPrice: 40000,
          unit: 'botol',
        })
        .expect(409);

      expect(res.body).toEqual({
        message: 'Kode barang sudah terdaftar',
        code: ErrorCode.CODE_ALREADY_EXISTS,
      });
    });

    it('rejects negative prices, negative minimumStock/initialStock, non-integer prices, blank fields, and unknown fields with 400', async () => {
      const basePayload = {
        code: 'TEST-01',
        name: 'Produk Uji',
        categoryId: CAT_OLI_ID,
        purchasePrice: 10000,
        sellingPrice: 15000,
        unit: 'pcs',
      };

      await request(app.getHttpServer())
        .post('/api/products')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ ...basePayload, purchasePrice: -1 })
        .expect(400);

      await request(app.getHttpServer())
        .post('/api/products')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ ...basePayload, sellingPrice: -500 })
        .expect(400);

      await request(app.getHttpServer())
        .post('/api/products')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ ...basePayload, minimumStock: -1 })
        .expect(400);

      await request(app.getHttpServer())
        .post('/api/products')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ ...basePayload, initialStock: -2 })
        .expect(400);

      await request(app.getHttpServer())
        .post('/api/products')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ ...basePayload, sellingPrice: '15000' })
        .expect(400);

      await request(app.getHttpServer())
        .post('/api/products')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ ...basePayload, code: '   ' })
        .expect(400);

      await request(app.getHttpServer())
        .post('/api/products')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ ...basePayload, code: 'X'.repeat(51) })
        .expect(400);

      await request(app.getHttpServer())
        .post('/api/products')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ ...basePayload, stockQuantity: 99 })
        .expect(400);

      await request(app.getHttpServer())
        .post('/api/products')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ ...basePayload, code: 12345 })
        .expect(400);

      await request(app.getHttpServer())
        .post('/api/products')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ ...basePayload, brand: 12345 })
        .expect(400);

      await request(app.getHttpServer())
        .post('/api/products')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ ...basePayload, minimumStock: null })
        .expect(400);

      await request(app.getHttpServer())
        .post('/api/products')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ ...basePayload, initialStock: null })
        .expect(400);

      // Boundary 0 (non-negative) is accepted
      const zeroPriceRes = await request(app.getHttpServer())
        .post('/api/products')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          ...basePayload,
          code: 'FREE-01',
          purchasePrice: 0,
          sellingPrice: 0,
          minimumStock: 0,
          initialStock: 0,
        })
        .expect(201);
      expect(zeroPriceRes.body.data).toMatchObject({
        code: 'FREE-01',
        purchasePrice: 0,
        sellingPrice: 0,
        minimumStock: 0,
        stockQuantity: 0,
        stockStatus: 'HABIS',
      });
    });

    it('rejects unknown categoryId with 404 NOT_FOUND and KASIR with 403 FORBIDDEN', async () => {
      const missingCat = await request(app.getHttpServer())
        .post('/api/products')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          code: 'OLI-NEW',
          name: 'Oli Baru',
          categoryId: UNKNOWN_ID,
          purchasePrice: 10000,
          sellingPrice: 15000,
          unit: 'botol',
        })
        .expect(404);
      expect(missingCat.body).toEqual({
        message: 'Kategori tidak ditemukan',
        code: ErrorCode.NOT_FOUND,
      });

      const kasirRes = await request(app.getHttpServer())
        .post('/api/products')
        .set('Authorization', `Bearer ${kasirToken}`)
        .send({
          code: 'OLI-KASIR',
          name: 'Oli Kasir',
          categoryId: CAT_OLI_ID,
          purchasePrice: 10000,
          sellingPrice: 15000,
          unit: 'botol',
        })
        .expect(403);
      expect(kasirRes.body).toMatchObject({ code: ErrorCode.FORBIDDEN });
    });
  });

  describe('PATCH /api/products/:id & deactivation (no DELETE)', () => {
    it('updates partial fields without resetting minimumStock and deactivates product via isActive=false', async () => {
      const renameRes = await request(app.getHttpServer())
        .patch(`/api/products/${PROD_AVAILABLE_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: '  Oli Yamalube Sport 1L  ', sellingPrice: 48000 })
        .expect(200);

      expect(renameRes.body.data).toMatchObject({
        id: PROD_AVAILABLE_ID,
        name: 'Oli Yamalube Sport 1L',
        sellingPrice: 48000,
        minimumStock: 5,
        stockQuantity: 15,
      });

      const deactivateRes = await request(app.getHttpServer())
        .patch(`/api/products/${PROD_LOW_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ isActive: false })
        .expect(200);

      expect(deactivateRes.body.data).toMatchObject({
        id: PROD_LOW_ID,
        isActive: false,
        minimumStock: 5,
      });

      // Deactivated product no longer appears in default GET /products or /products/low-stock
      const activeList = await request(app.getHttpServer())
        .get('/api/products')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(
        activeList.body.data.find((p: { id: string }) => p.id === PROD_LOW_ID),
      ).toBeUndefined();

      const lowStockList = await request(app.getHttpServer())
        .get('/api/products/low-stock')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(
        lowStockList.body.data.map((p: { id: string }) => p.id),
      ).toEqual([PROD_OUT_ID]);

      // Still accessible via isActive=false and detail endpoint
      const inactiveList = await request(app.getHttpServer())
        .get('/api/products?isActive=false')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(
        inactiveList.body.data.find(
          (p: { id: string }) => p.id === PROD_LOW_ID,
        ),
      ).toBeDefined();

      // Can reactivate, change own code casing, and clear brand with null
      const reactivated = await request(app.getHttpServer())
        .patch(`/api/products/${PROD_LOW_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ isActive: true, code: 'ban-001', brand: null })
        .expect(200);
      expect(reactivated.body.data).toMatchObject({
        id: PROD_LOW_ID,
        isActive: true,
        code: 'ban-001',
        brand: null,
      });
    });

    it('rejects null on non-nullable fields and non-string values on PATCH with 400 VALIDATION_ERROR', async () => {
      for (const invalidPayload of [
        { code: null },
        { name: null },
        { categoryId: null },
        { purchasePrice: null },
        { sellingPrice: null },
        { unit: null },
        { minimumStock: null },
        { isActive: null },
        { code: 123 },
        { brand: 123 },
      ]) {
        const res = await request(app.getHttpServer())
          .patch(`/api/products/${PROD_AVAILABLE_ID}`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send(invalidPayload)
          .expect(400);
        expect(res.body).toMatchObject({ code: ErrorCode.VALIDATION_ERROR });
      }
    });

    it('rejects stockQuantity, initialStock, negative price, non-boolean isActive, duplicate code, and KASIR', async () => {
      await request(app.getHttpServer())
        .patch(`/api/products/${PROD_AVAILABLE_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ stockQuantity: 999 })
        .expect(400);

      await request(app.getHttpServer())
        .patch(`/api/products/${PROD_AVAILABLE_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ initialStock: 10 })
        .expect(400);

      await request(app.getHttpServer())
        .patch(`/api/products/${PROD_AVAILABLE_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ purchasePrice: -100 })
        .expect(400);

      await request(app.getHttpServer())
        .patch(`/api/products/${PROD_AVAILABLE_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ isActive: 'false' })
        .expect(400);

      const dupCode = await request(app.getHttpServer())
        .patch(`/api/products/${PROD_AVAILABLE_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ code: 'ban-001' })
        .expect(409);
      expect(dupCode.body).toEqual({
        message: 'Kode barang sudah terdaftar',
        code: ErrorCode.CODE_ALREADY_EXISTS,
      });

      const kasirRes = await request(app.getHttpServer())
        .patch(`/api/products/${PROD_AVAILABLE_ID}`)
        .set('Authorization', `Bearer ${kasirToken}`)
        .send({ isActive: false })
        .expect(403);
      expect(kasirRes.body).toMatchObject({ code: ErrorCode.FORBIDDEN });
    });

    it('does not expose DELETE /api/products/:id (deactivation only)', async () => {
      await request(app.getHttpServer())
        .delete(`/api/products/${PROD_AVAILABLE_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(404);
    });
  });
});

