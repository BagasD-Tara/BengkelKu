import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { PaymentMethod, Role } from '@prisma/client';
import request from 'supertest';
import { ErrorCode } from '../errors/error-codes';
import { AllExceptionsFilter } from '../filters/all-exceptions.filter';
import { ResponseInterceptor } from '../interceptors/response.interceptor';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';
import { PrismaModule } from '../../prisma/prisma.module';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthModule } from '../../modules/auth/auth.module';
import { AuthService } from '../../modules/auth/auth.service';
import { CategoriesModule } from '../../modules/categories/categories.module';
import { CategoriesService } from '../../modules/categories/categories.service';
import { DashboardModule } from '../../modules/dashboard/dashboard.module';
import { DashboardService } from '../../modules/dashboard/dashboard.service';
import { HealthModule } from '../../modules/health/health.module';
import { HealthService } from '../../modules/health/health.service';
import { ProductsModule } from '../../modules/products/products.module';
import { ProductsService } from '../../modules/products/products.service';
import { ReportsModule } from '../../modules/reports/reports.module';
import { ReportsService } from '../../modules/reports/reports.service';
import { StockModule } from '../../modules/stock/stock.module';
import { StockService } from '../../modules/stock/stock.service';
import { TransactionsModule } from '../../modules/transactions/transactions.module';
import { TransactionsService } from '../../modules/transactions/transactions.service';
import { UsersModule } from '../../modules/users/users.module';
import { UsersService } from '../../modules/users/users.service';

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const KASIR_ID = '22222222-2222-4222-8222-222222222222';
const SAMPLE_UUID = '33333333-3333-4333-8333-333333333333';

interface EndpointCase {
  label: string;
  method: 'get' | 'post' | 'patch' | 'delete';
  path: string;
  body?: Record<string, unknown>;
  headers?: Record<string, string>;
  expectedSuccessStatus: number;
}

describe('Endpoint Role Guard Matrix (HTTP / OWNER vs KASIR)', () => {
  let app: INestApplication;
  let ownerToken: string;
  let kasirToken: string;

  beforeAll(async () => {
    const usersById: Record<string, unknown> = {
      [OWNER_ID]: {
        id: OWNER_ID,
        name: 'Owner Bengkel',
        email: 'owner@bengkelku.id',
        role: Role.OWNER,
        isActive: true,
        createdAt: new Date('2026-11-21T03:16:24.000Z'),
      },
      [KASIR_ID]: {
        id: KASIR_ID,
        name: 'Kasir Bengkel',
        email: 'kasir@bengkelku.id',
        role: Role.KASIR,
        isActive: true,
        createdAt: new Date('2026-11-21T03:20:00.000Z'),
      },
    };

    const prismaMock = {
      user: {
        findUnique: jest.fn(({ where }: { where: { id?: string } }) =>
          Promise.resolve(where.id ? (usersById[where.id] ?? null) : null),
        ),
      },
    };

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              JWT_SECRET: 'test-roles-matrix-jwt-secret',
              JWT_EXPIRES_IN: '7d',
              NODE_ENV: 'test',
            }),
          ],
        }),
        PrismaModule,
        HealthModule,
        AuthModule,
        UsersModule,
        CategoriesModule,
        ProductsModule,
        StockModule,
        TransactionsModule,
        DashboardModule,
        ReportsModule,
      ],
      providers: [
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .overrideProvider(HealthService)
      .useValue({ check: jest.fn().mockResolvedValue({ status: 'ok' }) })
      .overrideProvider(AuthService)
      .useValue({
        login: jest.fn().mockResolvedValue({ accessToken: 'tok', user: {} }),
        getProfile: jest.fn().mockResolvedValue(usersById[KASIR_ID]),
      })
      .overrideProvider(UsersService)
      .useValue({
        findAll: jest.fn().mockResolvedValue({
          data: [],
          meta: { page: 1, limit: 20, total: 0, totalPages: 1 },
        }),
        create: jest.fn().mockResolvedValue({ id: SAMPLE_UUID }),
        update: jest.fn().mockResolvedValue({ id: SAMPLE_UUID }),
      })
      .overrideProvider(CategoriesService)
      .useValue({
        findAll: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({ id: SAMPLE_UUID }),
        update: jest.fn().mockResolvedValue({ id: SAMPLE_UUID }),
        remove: jest.fn().mockResolvedValue({ deleted: true }),
      })
      .overrideProvider(ProductsService)
      .useValue({
        findAll: jest.fn().mockResolvedValue({
          data: [],
          meta: { page: 1, limit: 20, total: 0, totalPages: 1 },
        }),
        findLowStock: jest.fn().mockResolvedValue({
          data: [],
          meta: { page: 1, limit: 20, total: 0, totalPages: 1 },
        }),
        findOne: jest.fn().mockResolvedValue({ id: SAMPLE_UUID }),
        create: jest.fn().mockResolvedValue({ id: SAMPLE_UUID }),
        update: jest.fn().mockResolvedValue({ id: SAMPLE_UUID }),
      })
      .overrideProvider(StockService)
      .useValue({
        stockIn: jest.fn().mockResolvedValue({ id: SAMPLE_UUID }),
        findMovements: jest.fn().mockResolvedValue({
          data: [],
          meta: { page: 1, limit: 20, total: 0, totalPages: 1 },
        }),
        adjust: jest.fn().mockResolvedValue({ id: SAMPLE_UUID }),
      })
      .overrideProvider(TransactionsService)
      .useValue({
        create: jest.fn().mockResolvedValue({
          replayed: false,
          transaction: { id: SAMPLE_UUID },
        }),
        findAll: jest.fn().mockResolvedValue({
          data: [],
          meta: { page: 1, limit: 20, total: 0, totalPages: 1 },
        }),
        findOne: jest.fn().mockResolvedValue({ id: SAMPLE_UUID }),
        cancel: jest.fn().mockResolvedValue({ id: SAMPLE_UUID }),
      })
      .overrideProvider(DashboardService)
      .useValue({
        getSummary: jest.fn().mockResolvedValue({ todayRevenue: 0 }),
      })
      .overrideProvider(ReportsService)
      .useValue({
        getSales: jest.fn().mockResolvedValue({ summary: {} }),
        getTopProducts: jest.fn().mockResolvedValue([]),
        getStock: jest.fn().mockResolvedValue([]),
      })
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

    const jwtService = moduleRef.get(JwtService);
    ownerToken = await jwtService.signAsync({ sub: OWNER_ID, role: Role.OWNER });
    kasirToken = await jwtService.signAsync({ sub: KASIR_ID, role: Role.KASIR });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  function sendRequest(endpoint: EndpointCase, token?: string) {
    const req = request(app.getHttpServer())[endpoint.method](endpoint.path);
    if (token) {
      req.set('Authorization', `Bearer ${token}`);
    }
    if (endpoint.headers) {
      for (const [k, v] of Object.entries(endpoint.headers)) {
        req.set(k, v);
      }
    }
    if (endpoint.body) {
      req.send(endpoint.body);
    }
    return req;
  }

  const ownerOnlyEndpoints: EndpointCase[] = [
    {
      label: 'GET /api/users',
      method: 'get',
      path: '/api/users',
      expectedSuccessStatus: 200,
    },
    {
      label: 'POST /api/users',
      method: 'post',
      path: '/api/users',
      body: {
        name: 'Kasir Baru',
        email: 'kasirbaru@bengkelku.id',
        password: 'Password123',
      },
      expectedSuccessStatus: 201,
    },
    {
      label: 'PATCH /api/users/:id',
      method: 'patch',
      path: `/api/users/${SAMPLE_UUID}`,
      body: { name: 'Kasir Update' },
      expectedSuccessStatus: 200,
    },
    {
      label: 'POST /api/categories',
      method: 'post',
      path: '/api/categories',
      body: { name: 'Oli Mesin' },
      expectedSuccessStatus: 201,
    },
    {
      label: 'PATCH /api/categories/:id',
      method: 'patch',
      path: `/api/categories/${SAMPLE_UUID}`,
      body: { name: 'Oli Mesin Updated' },
      expectedSuccessStatus: 200,
    },
    {
      label: 'DELETE /api/categories/:id',
      method: 'delete',
      path: `/api/categories/${SAMPLE_UUID}`,
      expectedSuccessStatus: 200,
    },
    {
      label: 'POST /api/products',
      method: 'post',
      path: '/api/products',
      body: {
        code: 'OLI-001',
        name: 'Oli 1L',
        categoryId: SAMPLE_UUID,
        purchasePrice: 30000,
        sellingPrice: 45000,
        unit: 'botol',
      },
      expectedSuccessStatus: 201,
    },
    {
      label: 'PATCH /api/products/:id',
      method: 'patch',
      path: `/api/products/${SAMPLE_UUID}`,
      body: { name: 'Oli 1L Updated' },
      expectedSuccessStatus: 200,
    },
    {
      label: 'POST /api/stock-adjustments',
      method: 'post',
      path: '/api/stock-adjustments',
      body: {
        productId: SAMPLE_UUID,
        newQuantity: 10,
        notes: 'Stock opname',
      },
      expectedSuccessStatus: 201,
    },
    {
      label: 'POST /api/transactions/:id/cancel',
      method: 'post',
      path: `/api/transactions/${SAMPLE_UUID}/cancel`,
      body: { reason: 'Salah input barang' },
      expectedSuccessStatus: 200,
    },
    {
      label: 'GET /api/reports/sales',
      method: 'get',
      path: '/api/reports/sales',
      expectedSuccessStatus: 200,
    },
    {
      label: 'GET /api/reports/top-products',
      method: 'get',
      path: '/api/reports/top-products',
      expectedSuccessStatus: 200,
    },
    {
      label: 'GET /api/reports/stock',
      method: 'get',
      path: '/api/reports/stock',
      expectedSuccessStatus: 200,
    },
  ];

  const sharedAuthEndpoints: EndpointCase[] = [
    {
      label: 'GET /api/auth/me',
      method: 'get',
      path: '/api/auth/me',
      expectedSuccessStatus: 200,
    },
    {
      label: 'GET /api/categories',
      method: 'get',
      path: '/api/categories',
      expectedSuccessStatus: 200,
    },
    {
      label: 'GET /api/products',
      method: 'get',
      path: '/api/products',
      expectedSuccessStatus: 200,
    },
    {
      label: 'GET /api/products/low-stock',
      method: 'get',
      path: '/api/products/low-stock',
      expectedSuccessStatus: 200,
    },
    {
      label: 'GET /api/products/:id',
      method: 'get',
      path: `/api/products/${SAMPLE_UUID}`,
      expectedSuccessStatus: 200,
    },
    {
      label: 'POST /api/stock-in',
      method: 'post',
      path: '/api/stock-in',
      body: {
        productId: SAMPLE_UUID,
        quantity: 5,
        unitCost: 25000,
      },
      expectedSuccessStatus: 201,
    },
    {
      label: 'GET /api/stock-movements',
      method: 'get',
      path: '/api/stock-movements',
      expectedSuccessStatus: 200,
    },
    {
      label: 'POST /api/transactions',
      method: 'post',
      path: '/api/transactions',
      headers: { 'Idempotency-Key': SAMPLE_UUID },
      body: {
        items: [{ productId: SAMPLE_UUID, quantity: 1 }],
        paymentMethod: PaymentMethod.TUNAI,
      },
      expectedSuccessStatus: 201,
    },
    {
      label: 'GET /api/transactions',
      method: 'get',
      path: '/api/transactions',
      expectedSuccessStatus: 200,
    },
    {
      label: 'GET /api/transactions/:id',
      method: 'get',
      path: `/api/transactions/${SAMPLE_UUID}`,
      expectedSuccessStatus: 200,
    },
    {
      label: 'GET /api/dashboard',
      method: 'get',
      path: '/api/dashboard',
      expectedSuccessStatus: 200,
    },
  ];

  describe('Public endpoints', () => {
    it('allows GET /api/health without token', async () => {
      await request(app.getHttpServer()).get('/api/health').expect(200);
    });

    it('allows POST /api/auth/login without token', async () => {
      await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: 'owner@bengkelku.id', password: 'Password123!' })
        .expect(200);
    });
  });

  describe('OWNER-only endpoints', () => {
    it.each(ownerOnlyEndpoints)(
      'returns 403 FORBIDDEN for KASIR on $label',
      async (endpoint) => {
        const res = await sendRequest(endpoint, kasirToken).expect(403);
        expect(res.body).toEqual({
          message: 'Anda tidak memiliki akses untuk aksi ini',
          code: ErrorCode.FORBIDDEN,
        });
      },
    );

    it.each(ownerOnlyEndpoints)(
      'allows OWNER on $label',
      async (endpoint) => {
        await sendRequest(endpoint, ownerToken).expect(
          endpoint.expectedSuccessStatus,
        );
      },
    );

    it.each(ownerOnlyEndpoints)(
      'returns 401 UNAUTHORIZED without token on $label',
      async (endpoint) => {
        const res = await sendRequest(endpoint).expect(401);
        expect(res.body).toMatchObject({
          code: ErrorCode.UNAUTHORIZED,
        });
      },
    );
  });

  describe('OWNER & KASIR shared authenticated endpoints', () => {
    it.each(sharedAuthEndpoints)(
      'allows OWNER and KASIR on $label',
      async (endpoint) => {
        await sendRequest(endpoint, ownerToken).expect(
          endpoint.expectedSuccessStatus,
        );
        await sendRequest(endpoint, kasirToken).expect(
          endpoint.expectedSuccessStatus,
        );
      },
    );

    it.each(sharedAuthEndpoints)(
      'returns 401 UNAUTHORIZED without token on $label',
      async (endpoint) => {
        const res = await sendRequest(endpoint).expect(401);
        expect(res.body).toMatchObject({
          code: ErrorCode.UNAUTHORIZED,
        });
      },
    );
  });
});

