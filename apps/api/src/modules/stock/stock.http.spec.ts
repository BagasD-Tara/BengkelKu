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
import { ProductsModule } from '../products/products.module';
import { StockModule } from './stock.module';

interface MockUserRecord {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  createdAt: Date;
}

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
  referenceId: string | null;
  notes: string | null;
  createdAt: Date;
}

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const KASIR_ID = '22222222-2222-4222-8222-222222222222';
const INACTIVE_USER_ID = '22222222-2222-4222-8222-222222222299';
const CAT_OLI_ID = '33333333-3333-4333-8333-333333333333';
const PROD_OLI_ID = '55555555-5555-4555-8555-555555555555';
const PROD_BAN_ID = '66666666-6666-4666-8666-666666666666';
const PROD_INACTIVE_ID = '88888888-8888-4888-8888-888888888888';
const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999';

function matchesMovementWhere(
  record: MockStockMovementRecord,
  where?: Record<string, unknown>,
): boolean {
  if (!where) return true;
  if (where.productId !== undefined && record.productId !== where.productId) {
    return false;
  }
  if (
    where.movementType !== undefined &&
    record.movementType !== where.movementType
  ) {
    return false;
  }
  if (where.createdAt && typeof where.createdAt === 'object') {
    const cond = where.createdAt as { gte?: Date; lte?: Date };
    if (cond.gte && record.createdAt.getTime() < cond.gte.getTime()) {
      return false;
    }
    if (cond.lte && record.createdAt.getTime() > cond.lte.getTime()) {
      return false;
    }
  }
  return true;
}

describe('Stock HTTP flow (POST /api/stock-in, GET /api/stock-movements, anti free-edit)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let usersById: Record<string, MockUserRecord>;
  let categoriesStore: Map<string, MockCategoryRecord>;
  let productsStore: Map<string, MockProductRecord>;
  let movementsStore: MockStockMovementRecord[];
  let ownerToken: string;
  let kasirToken: string;
  let inactiveToken: string;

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

  const hydrateMovement = (record: MockStockMovementRecord) => {
    const product = productsStore.get(record.productId);
    const user = usersById[record.userId];
    return {
      ...record,
      product: product
        ? {
            id: product.id,
            code: product.code,
            name: product.name,
            unit: product.unit,
          }
        : null,
      user: user ? { id: user.id, name: user.name } : null,
    };
  };

  beforeAll(async () => {
    categoriesStore = new Map();
    productsStore = new Map();
    movementsStore = [];

    usersById = {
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
      [INACTIVE_USER_ID]: {
        id: INACTIVE_USER_ID,
        name: 'Kasir Nonaktif',
        email: 'nonaktif@bengkelku.id',
        role: Role.KASIR,
        isActive: false,
        createdAt: new Date('2026-11-21T03:15:00.000Z'),
      },
    };

    const productDelegate = {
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
      findFirst: jest.fn(({ where }) => {
        const found = Array.from(productsStore.values()).find((p) => {
          if (where?.id?.not && p.id === where.id.not) return false;
          if (where?.code?.equals) {
            return p.code.toLowerCase() === where.code.equals.toLowerCase();
          }
          return false;
        });
        return Promise.resolve(found ? { id: found.id } : null);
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
          referenceId: data.referenceId ?? null,
          notes: data.notes ?? null,
          createdAt: new Date(),
        };
        movementsStore.push(record);
        return Promise.resolve(hydrateMovement(record));
      }),
      findMany: jest.fn(({ where, skip = 0, take = 20 }) => {
        const filtered = movementsStore
          .filter((m) => matchesMovementWhere(m, where))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return Promise.resolve(
          filtered.slice(skip, skip + take).map(hydrateMovement),
        );
      }),
      count: jest.fn(({ where }) => {
        const total = movementsStore.filter((m) =>
          matchesMovementWhere(m, where),
        ).length;
        return Promise.resolve(total);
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
        (
          cb: (tx: {
            product: typeof productDelegate;
            stockMovement: typeof stockMovementDelegate;
          }) => Promise<unknown>,
        ) =>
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
              JWT_SECRET: 'test-stock-http-jwt-secret',
              JWT_EXPIRES_IN: '7d',
              NODE_ENV: 'test',
            }),
          ],
        }),
        PrismaModule,
        AuthModule,
        ProductsModule,
        StockModule,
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

    const baseDate = new Date('2026-11-20T03:00:00.000Z');
    productsStore.set(PROD_OLI_ID, {
      id: PROD_OLI_ID,
      code: 'OLI-001',
      name: 'Oli Mesin Yamalube 1L',
      categoryId: CAT_OLI_ID,
      brand: 'Yamalube',
      purchasePrice: 35000,
      sellingPrice: 45000,
      stockQuantity: 10,
      minimumStock: 5,
      unit: 'botol',
      isActive: true,
      createdAt: baseDate,
      updatedAt: baseDate,
    });
    productsStore.set(PROD_BAN_ID, {
      id: PROD_BAN_ID,
      code: 'BAN-001',
      name: 'Ban Luar Tubeless 90/90',
      categoryId: CAT_OLI_ID,
      brand: 'IRC',
      purchasePrice: 180000,
      sellingPrice: 225000,
      stockQuantity: 4,
      minimumStock: 3,
      unit: 'pcs',
      isActive: true,
      createdAt: baseDate,
      updatedAt: baseDate,
    });
    productsStore.set(PROD_INACTIVE_ID, {
      id: PROD_INACTIVE_ID,
      code: 'OLI-OLD',
      name: 'Oli Lama Nonaktif',
      categoryId: CAT_OLI_ID,
      brand: null,
      purchasePrice: 20000,
      sellingPrice: 30000,
      stockQuantity: 2,
      minimumStock: 2,
      unit: 'botol',
      isActive: false,
      createdAt: baseDate,
      updatedAt: baseDate,
    });

    ownerToken = await jwtService.signAsync({ sub: OWNER_ID, role: Role.OWNER });
    kasirToken = await jwtService.signAsync({ sub: KASIR_ID, role: Role.KASIR });
    inactiveToken = await jwtService.signAsync({
      sub: INACTIVE_USER_ID,
      role: Role.KASIR,
    });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  describe('POST /api/stock-in', () => {
    it('increments stock and records MASUK movement for KASIR and OWNER without altering purchasePrice', async () => {
      const kasirRes = await request(app.getHttpServer())
        .post('/api/stock-in')
        .set('Authorization', `Bearer ${kasirToken}`)
        .send({
          productId: PROD_OLI_ID,
          quantity: 5,
          unitCost: 37500,
          notes: '  Restock pagi dari distributor A  ',
        })
        .expect(201);

      expect(kasirRes.body.data).toMatchObject({
        productId: PROD_OLI_ID,
        userId: KASIR_ID,
        movementType: MovementType.MASUK,
        quantityChange: 5,
        stockAfter: 15,
        unitCost: 37500,
        referenceId: null,
        notes: 'Restock pagi dari distributor A',
        product: {
          id: PROD_OLI_ID,
          code: 'OLI-001',
          name: 'Oli Mesin Yamalube 1L',
          unit: 'botol',
        },
        user: {
          id: KASIR_ID,
          name: 'Budi Kasir',
        },
      });
      expect(kasirRes.body.data.user).not.toHaveProperty('passwordHash');

      // Second stock-in by OWNER with unitCost=0 and whitespace notes -> normalized to null
      const ownerRes = await request(app.getHttpServer())
        .post('/api/stock-in')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          productId: PROD_OLI_ID,
          quantity: 3,
          unitCost: 0,
          notes: '   ',
        })
        .expect(201);

      expect(ownerRes.body.data).toMatchObject({
        productId: PROD_OLI_ID,
        userId: OWNER_ID,
        movementType: MovementType.MASUK,
        quantityChange: 3,
        stockAfter: 18,
        unitCost: 0,
        notes: null,
      });

      // Verify product stock increased to 18 and purchasePrice stayed 35000 (SRS 8.3)
      const productDetail = await request(app.getHttpServer())
        .get(`/api/products/${PROD_OLI_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(productDetail.body.data).toMatchObject({
        id: PROD_OLI_ID,
        stockQuantity: 18,
        purchasePrice: 35000,
      });
      expect(movementsStore).toHaveLength(2);
    });

    it('rejects inactive product with 422 PRODUCT_INACTIVE without modifying stock', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/stock-in')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          productId: PROD_INACTIVE_ID,
          quantity: 5,
          unitCost: 20000,
        })
        .expect(422);

      expect(res.body).toEqual({
        message: 'Barang Oli Lama Nonaktif sedang nonaktif',
        code: ErrorCode.PRODUCT_INACTIVE,
      });
      expect(productsStore.get(PROD_INACTIVE_ID)?.stockQuantity).toBe(2);
      expect(movementsStore).toHaveLength(0);
    });

    it('rejects unknown product with 404 NOT_FOUND without modifying stock', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/stock-in')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          productId: UNKNOWN_ID,
          quantity: 5,
          unitCost: 20000,
        })
        .expect(404);

      expect(res.body).toEqual({
        message: 'Barang tidak ditemukan',
        code: ErrorCode.NOT_FOUND,
      });
      expect(movementsStore).toHaveLength(0);
    });

    it('rejects invalid payloads (quantity <= 0, negative unitCost, coerced strings/booleans, extra fields) with 400 VALIDATION_ERROR', async () => {
      const base = {
        productId: PROD_OLI_ID,
        quantity: 5,
        unitCost: 35000,
      };

      for (const invalidPayload of [
        { ...base, productId: 'not-a-uuid' },
        { ...base, quantity: 0 },
        { ...base, quantity: -5 },
        { ...base, quantity: 1.5 },
        { ...base, quantity: '5' },
        { ...base, quantity: true },
        { ...base, unitCost: -100 },
        { ...base, unitCost: '35000' },
        { ...base, unitCost: false },
        { ...base, notes: 12345 },
        { ...base, stockQuantity: 999 },
        { ...base, stockAfter: 999 },
        { ...base, movementType: MovementType.JUAL },
        { ...base, userId: OWNER_ID },
      ]) {
        const res = await request(app.getHttpServer())
          .post('/api/stock-in')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send(invalidPayload)
          .expect(400);
        expect(res.body).toMatchObject({ code: ErrorCode.VALIDATION_ERROR });
      }

      expect(productsStore.get(PROD_OLI_ID)?.stockQuantity).toBe(10);
      expect(movementsStore).toHaveLength(0);
    });

    it('rejects unauthenticated (401) and inactive user (403 USER_INACTIVE)', async () => {
      const unauth = await request(app.getHttpServer())
        .post('/api/stock-in')
        .send({ productId: PROD_OLI_ID, quantity: 2, unitCost: 35000 })
        .expect(401);
      expect(unauth.body).toMatchObject({ code: ErrorCode.UNAUTHORIZED });

      const inactive = await request(app.getHttpServer())
        .post('/api/stock-in')
        .set('Authorization', `Bearer ${inactiveToken}`)
        .send({ productId: PROD_OLI_ID, quantity: 2, unitCost: 35000 })
        .expect(403);
      expect(inactive.body).toMatchObject({ code: ErrorCode.USER_INACTIVE });
    });
  });

  describe('GET /api/stock-movements', () => {
    beforeEach(() => {
      movementsStore.push(
        {
          id: 'm-nov20-end',
          productId: PROD_OLI_ID,
          userId: OWNER_ID,
          movementType: MovementType.MASUK,
          quantityChange: 10,
          stockAfter: 10,
          unitCost: 35000,
          referenceId: null,
          notes: 'Masuk 20 Nov 23:59:59 WIB',
          createdAt: new Date('2026-11-20T16:59:59.000Z'),
        },
        {
          id: 'm-nov21-start',
          productId: PROD_OLI_ID,
          userId: KASIR_ID,
          movementType: MovementType.JUAL,
          quantityChange: -2,
          stockAfter: 8,
          unitCost: null,
          referenceId: 'tx-1',
          notes: 'Jual 21 Nov 00:00:00 WIB',
          createdAt: new Date('2026-11-20T17:00:00.000Z'),
        },
        {
          id: 'm-nov21-end',
          productId: PROD_BAN_ID,
          userId: KASIR_ID,
          movementType: MovementType.MASUK,
          quantityChange: 4,
          stockAfter: 4,
          unitCost: 180000,
          referenceId: null,
          notes: 'Masuk 21 Nov 23:59:59 WIB',
          createdAt: new Date('2026-11-21T16:59:59.000Z'),
        },
        {
          id: 'm-nov22-start',
          productId: PROD_OLI_ID,
          userId: OWNER_ID,
          movementType: MovementType.PENYESUAIAN,
          quantityChange: 2,
          stockAfter: 10,
          unitCost: null,
          referenceId: null,
          notes: 'Opname 22 Nov 00:00:00 WIB',
          createdAt: new Date('2026-11-21T17:00:00.000Z'),
        },
      );
    });

    it('returns movements ordered by createdAt desc with pagination for OWNER and KASIR', async () => {
      const ownerRes = await request(app.getHttpServer())
        .get('/api/stock-movements?page=1&limit=2')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);

      expect(ownerRes.body.meta).toEqual({
        page: 1,
        limit: 2,
        total: 4,
        totalPages: 2,
      });
      expect(ownerRes.body.data.map((m: { id: string }) => m.id)).toEqual([
        'm-nov22-start',
        'm-nov21-end',
      ]);

      const kasirRes = await request(app.getHttpServer())
        .get('/api/stock-movements?page=2&limit=2')
        .set('Authorization', `Bearer ${kasirToken}`)
        .expect(200);

      expect(kasirRes.body.data.map((m: { id: string }) => m.id)).toEqual([
        'm-nov21-start',
        'm-nov20-end',
      ]);
    });

    it('filters by productId, movementType, and exact WIB date range boundaries', async () => {
      // Exact single-day WIB filter: 2026-11-21 -> [2026-11-20T17:00:00Z, 2026-11-21T16:59:59.999Z]
      const nov21Res = await request(app.getHttpServer())
        .get('/api/stock-movements?startDate=2026-11-21&endDate=2026-11-21')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(nov21Res.body.data.map((m: { id: string }) => m.id)).toEqual([
        'm-nov21-end',
        'm-nov21-start',
      ]);

      // Filter by productId + WIB date range
      const byProductAndDate = await request(app.getHttpServer())
        .get(
          `/api/stock-movements?productId=${PROD_OLI_ID}&startDate=2026-11-21&endDate=2026-11-22`,
        )
        .set('Authorization', `Bearer ${kasirToken}`)
        .expect(200);
      expect(
        byProductAndDate.body.data.map((m: { id: string }) => m.id),
      ).toEqual(['m-nov22-start', 'm-nov21-start']);

      // Filter by movementType + productId
      const byType = await request(app.getHttpServer())
        .get(
          `/api/stock-movements?productId=${PROD_OLI_ID}&movementType=MASUK`,
        )
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(byType.body.data.map((m: { id: string }) => m.id)).toEqual([
        'm-nov20-end',
      ]);

      // startDate-only & endDate-only
      const startOnly = await request(app.getHttpServer())
        .get('/api/stock-movements?startDate=2026-11-22')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(startOnly.body.data.map((m: { id: string }) => m.id)).toEqual([
        'm-nov22-start',
      ]);

      const endOnly = await request(app.getHttpServer())
        .get('/api/stock-movements?endDate=2026-11-20')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(endOnly.body.data.map((m: { id: string }) => m.id)).toEqual([
        'm-nov20-end',
      ]);
    });

    it('rejects invalid query params (endDate < startDate, fake date, invalid UUID/enum, limit > 100) with 400 VALIDATION_ERROR', async () => {
      const invertedRange = await request(app.getHttpServer())
        .get('/api/stock-movements?startDate=2026-11-22&endDate=2026-11-21')
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(400);
      expect(invertedRange.body).toEqual({
        message: 'endDate tidak boleh sebelum startDate',
        code: ErrorCode.VALIDATION_ERROR,
      });

      for (const qs of [
        'startDate=2026-02-30',
        'endDate=not-a-date',
        'productId=not-a-uuid',
        'movementType=INVALID_TYPE',
        'limit=101',
        'page=0',
      ]) {
        const res = await request(app.getHttpServer())
          .get(`/api/stock-movements?${qs}`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(400);
        expect(res.body).toMatchObject({ code: ErrorCode.VALIDATION_ERROR });
      }

      await request(app.getHttpServer())
        .get('/api/stock-movements')
        .expect(401);
    });
  });

  describe('Stock cannot be edited freely (FR-07)', () => {
    it('blocks direct stock edits on PATCH /api/products/:id and POST /api/products with 400 VALIDATION_ERROR', async () => {
      for (const payload of [
        { stockQuantity: 999 },
        { stock_quantity: 999 },
        { initialStock: 50 },
        { name: 'Oli Baru', stockQuantity: 50 },
      ]) {
        const res = await request(app.getHttpServer())
          .patch(`/api/products/${PROD_OLI_ID}`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send(payload)
          .expect(400);
        expect(res.body).toMatchObject({ code: ErrorCode.VALIDATION_ERROR });
      }

      // Verify stockQuantity and stock_movements are untouched
      expect(productsStore.get(PROD_OLI_ID)?.stockQuantity).toBe(10);
      expect(movementsStore).toHaveLength(0);

      // POST /api/products rejects direct stockQuantity
      await request(app.getHttpServer())
        .post('/api/products')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          code: 'OLI-NEW',
          name: 'Oli Baru',
          categoryId: CAT_OLI_ID,
          purchasePrice: 30000,
          sellingPrice: 40000,
          unit: 'botol',
          stockQuantity: 20,
        })
        .expect(400);

      // POST /api/products with initialStock goes through StockService and creates a MASUK movement
      const created = await request(app.getHttpServer())
        .post('/api/products')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          code: 'OLI-NEW',
          name: 'Oli Baru',
          categoryId: CAT_OLI_ID,
          purchasePrice: 30000,
          sellingPrice: 40000,
          unit: 'botol',
          initialStock: 8,
        })
        .expect(201);

      const movs = await request(app.getHttpServer())
        .get(`/api/stock-movements?productId=${created.body.data.id}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      expect(movs.body.data).toHaveLength(1);
      expect(movs.body.data[0]).toMatchObject({
        movementType: MovementType.MASUK,
        quantityChange: 8,
        stockAfter: 8,
        notes: 'Stok awal',
      });
    });

    it('does not expose mutation endpoints on stock-movements history', async () => {
      await request(app.getHttpServer())
        .patch(`/api/stock-movements/${UNKNOWN_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ quantityChange: 100 })
        .expect(404);

      await request(app.getHttpServer())
        .delete(`/api/stock-movements/${UNKNOWN_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(404);
    });

    it('restricts POST /api/stock-adjustments to OWNER with mandatory non-empty notes and records PENYESUAIAN', async () => {
      // KASIR forbidden
      const kasirRes = await request(app.getHttpServer())
        .post('/api/stock-adjustments')
        .set('Authorization', `Bearer ${kasirToken}`)
        .send({
          productId: PROD_OLI_ID,
          newQuantity: 7,
          notes: 'Stock opname',
        })
        .expect(403);
      expect(kasirRes.body).toMatchObject({ code: ErrorCode.FORBIDDEN });

      // Blank/missing notes or negative newQuantity rejected
      for (const badPayload of [
        { productId: PROD_OLI_ID, newQuantity: 7 },
        { productId: PROD_OLI_ID, newQuantity: 7, notes: '   ' },
        { productId: PROD_OLI_ID, newQuantity: -1, notes: 'Opname' },
        { productId: PROD_OLI_ID, newQuantity: '7', notes: 'Opname' },
      ]) {
        const res = await request(app.getHttpServer())
          .post('/api/stock-adjustments')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send(badPayload)
          .expect(400);
        expect(res.body).toMatchObject({ code: ErrorCode.VALIDATION_ERROR });
      }

      // Valid Owner adjustment records audited PENYESUAIAN movement
      const adjRes = await request(app.getHttpServer())
        .post('/api/stock-adjustments')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          productId: PROD_OLI_ID,
          newQuantity: 7,
          notes: '  Hasil stock opname bulanan  ',
        })
        .expect(201);

      expect(adjRes.body.data).toMatchObject({
        productId: PROD_OLI_ID,
        userId: OWNER_ID,
        movementType: MovementType.PENYESUAIAN,
        quantityChange: -3,
        stockAfter: 7,
        notes: 'Hasil stock opname bulanan',
      });
      expect(productsStore.get(PROD_OLI_ID)?.stockQuantity).toBe(7);
    });
  });
});

