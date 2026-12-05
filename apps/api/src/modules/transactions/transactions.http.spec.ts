import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import {
  MovementType,
  PaymentMethod,
  Prisma,
  Role,
  TransactionStatus,
} from '@prisma/client';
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
import { TransactionsModule } from './transactions.module';

interface MockUserRecord {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  createdAt: Date;
}

interface MockProductRecord {
  id: string;
  code: string;
  name: string;
  sellingPrice: number;
  stockQuantity: number;
  isActive: boolean;
}

interface MockTransactionItemRecord {
  id: string;
  transactionId: string;
  productId: string;
  itemName: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

interface MockTransactionRecord {
  id: string;
  transactionNumber: string;
  idempotencyKey: string;
  userId: string;
  transactionDate: Date;
  subtotal: number;
  discount: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  status: TransactionStatus;
  cancelReason: string | null;
  cancelledBy: string | null;
  cancelledAt: Date | null;
  items: MockTransactionItemRecord[];
}

interface MockStockMovementRecord {
  id: string;
  productId: string;
  userId: string;
  movementType: MovementType;
  quantityChange: number;
  stockAfter: number;
  referenceId: string | null;
  notes: string | null;
  createdAt: Date;
}

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const INACTIVE_OWNER_ID = '11111111-1111-4111-8111-111111111199';
const KASIR_ID = '22222222-2222-4222-8222-222222222222';
const INACTIVE_USER_ID = '22222222-2222-4222-8222-222222222299';
const PROD_OLI_ID = '55555555-5555-4555-8555-555555555555';
const PROD_BUSI_ID = '66666666-6666-4666-8666-666666666666';
const PROD_SINGLE_ID = '77777777-7777-4777-8777-777777777777';
const PROD_ZERO_ID = '77777777-7777-4777-8777-777777777700';
const PROD_INACTIVE_ID = '88888888-8888-4888-8888-888888888888';
const UNKNOWN_PRODUCT_ID = '99999999-9999-4999-8999-999999999999';
const UNKNOWN_TRANSACTION_ID = '99999999-9999-4999-8999-999999999998';

function matchesTransactionWhere(
  record: MockTransactionRecord,
  where?: Record<string, unknown>,
): boolean {
  if (!where) return true;
  if (where.transactionNumber && typeof where.transactionNumber === 'object') {
    const cond = where.transactionNumber as { contains?: string; mode?: string };
    if (cond.contains) {
      const hay =
        cond.mode === 'insensitive'
          ? record.transactionNumber.toLowerCase()
          : record.transactionNumber;
      const needle =
        cond.mode === 'insensitive'
          ? cond.contains.toLowerCase()
          : cond.contains;
      if (!hay.includes(needle)) return false;
    }
  }
  if (where.status !== undefined && record.status !== where.status) {
    return false;
  }
  if (
    where.paymentMethod !== undefined &&
    record.paymentMethod !== where.paymentMethod
  ) {
    return false;
  }
  if (where.transactionDate && typeof where.transactionDate === 'object') {
    const cond = where.transactionDate as { gte?: Date; lte?: Date };
    if (cond.gte && record.transactionDate.getTime() < cond.gte.getTime()) {
      return false;
    }
    if (cond.lte && record.transactionDate.getTime() > cond.lte.getTime()) {
      return false;
    }
  }
  return true;
}

describe('Transactions HTTP flow (POST /api/transactions, GET /api/transactions, GET /api/transactions/:id, POST /api/transactions/:id/cancel)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let usersById: Record<string, MockUserRecord>;
  let productsStore: Map<string, MockProductRecord>;
  let transactionsStore: Map<string, MockTransactionRecord>;
  let movementsStore: MockStockMovementRecord[];
  let sequenceCounter: bigint;
  let failProductUpdateForId: string | null;
  let ownerToken: string;
  let inactiveOwnerToken: string;
  let kasirToken: string;
  let inactiveToken: string;

  const hydrateTransaction = (record: MockTransactionRecord) => {
    const user = usersById[record.userId];
    return {
      ...record,
      user: user ? { id: user.id, name: user.name } : { id: record.userId, name: '' },
      items: record.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        itemName: item.itemName,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        subtotal: item.subtotal,
      })),
    };
  };

  beforeAll(async () => {
    productsStore = new Map();
    transactionsStore = new Map();
    movementsStore = [];
    sequenceCounter = BigInt(0);
    failProductUpdateForId = null;

    usersById = {
      [OWNER_ID]: {
        id: OWNER_ID,
        name: 'Owner Bengkel',
        email: 'owner@bengkelku.id',
        role: Role.OWNER,
        isActive: true,
        createdAt: new Date('2026-11-21T03:00:00.000Z'),
      },
      [INACTIVE_OWNER_ID]: {
        id: INACTIVE_OWNER_ID,
        name: 'Owner Nonaktif',
        email: 'owner-nonaktif@bengkelku.id',
        role: Role.OWNER,
        isActive: false,
        createdAt: new Date('2026-11-21T03:05:00.000Z'),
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

    // Transactional mock backed by isolated per-tx snapshots & commit/rollback
    const buildTxDelegates = (
      txProducts: Map<string, MockProductRecord>,
      txTransactions: Map<string, MockTransactionRecord>,
      txMovements: MockStockMovementRecord[],
    ) => ({
      user: {
        findUnique: jest.fn(
          ({
            where,
            select,
          }: {
            where: { id?: string };
            select?: Record<string, boolean>;
          }) => {
            const found = where.id ? (usersById[where.id] ?? null) : null;
            if (!found || !select) return Promise.resolve(found);
            const out: Record<string, unknown> = {};
            for (const [k, enabled] of Object.entries(select)) {
              if (enabled) out[k] = found[k as keyof MockUserRecord];
            }
            return Promise.resolve(out);
          },
        ),
      },
      product: {
        findMany: jest.fn(({ where }: { where: { id: { in: string[] } } }) => {
          const rows = where.id.in
            .map((id) => txProducts.get(id))
            .filter((p): p is MockProductRecord => Boolean(p))
            .map((p) => ({ ...p }));
          return Promise.resolve(rows);
        }),
        findUnique: jest.fn(
          ({
            where,
            select,
          }: {
            where: { id: string };
            select?: Record<string, boolean>;
          }) => {
            const found = txProducts.get(where.id);
            if (!found) return Promise.resolve(null);
            if (!select) return Promise.resolve({ ...found });
            const out: Record<string, unknown> = {};
            for (const [k, enabled] of Object.entries(select)) {
              if (enabled) out[k] = found[k as keyof MockProductRecord];
            }
            return Promise.resolve(out);
          },
        ),
        findUniqueOrThrow: jest.fn(
          ({
            where,
            select,
          }: {
            where: { id: string };
            select?: Record<string, boolean>;
          }) => {
            const found = txProducts.get(where.id);
            if (!found) return Promise.reject(new Error('Product not found'));
            if (!select) return Promise.resolve({ ...found });
            const out: Record<string, unknown> = {};
            for (const [k, enabled] of Object.entries(select)) {
              if (enabled) out[k] = found[k as keyof MockProductRecord];
            }
            return Promise.resolve(out);
          },
        ),
        updateMany: jest.fn(
          ({
            where,
            data,
          }: {
            where: {
              id: string;
              isActive?: boolean;
              stockQuantity?: { gte: number };
            };
            data: { stockQuantity: { decrement: number } };
          }) => {
            const current = txProducts.get(where.id);
            if (!current) return Promise.resolve({ count: 0 });
            if (
              where.isActive !== undefined &&
              current.isActive !== where.isActive
            ) {
              return Promise.resolve({ count: 0 });
            }
            const minRequired = where.stockQuantity?.gte ?? 0;
            if (current.stockQuantity < minRequired) {
              return Promise.resolve({ count: 0 });
            }
            const nextStock =
              current.stockQuantity - data.stockQuantity.decrement;
            if (nextStock < 0) {
              throw new Error('CHECK constraint failed: chk_stock_nonneg');
            }
            txProducts.set(where.id, { ...current, stockQuantity: nextStock });
            return Promise.resolve({ count: 1 });
          },
        ),
        update: jest.fn(
          ({
            where,
            data,
            select,
          }: {
            where: { id: string };
            data: { stockQuantity?: { increment?: number; decrement?: number } };
            select?: Record<string, boolean>;
          }) => {
            if (failProductUpdateForId === where.id) {
              return Promise.reject(
                new Error(`Simulated DB error updating product ${where.id}`),
              );
            }
            const current = txProducts.get(where.id);
            if (!current) {
              return Promise.reject(new Error('Product not found'));
            }
            const delta =
              (data.stockQuantity?.increment ?? 0) -
              (data.stockQuantity?.decrement ?? 0);
            const nextStock = current.stockQuantity + delta;
            if (nextStock < 0) {
              throw new Error('CHECK constraint failed: chk_stock_nonneg');
            }
            const updated: MockProductRecord = {
              ...current,
              stockQuantity: nextStock,
            };
            txProducts.set(where.id, updated);
            if (!select) return Promise.resolve({ ...updated });
            const out: Record<string, unknown> = {};
            for (const [k, enabled] of Object.entries(select)) {
              if (enabled) out[k] = updated[k as keyof MockProductRecord];
            }
            return Promise.resolve(out);
          },
        ),
      },
      transaction: {
        findUnique: jest.fn(
          ({
            where,
          }: {
            where: { id?: string; idempotencyKey?: string };
          }) => {
            const found = where.id
              ? txTransactions.get(where.id)
              : Array.from(txTransactions.values()).find(
                  (t) => t.idempotencyKey === where.idempotencyKey,
                );
            return Promise.resolve(found ? hydrateTransaction(found) : null);
          },
        ),
        findUniqueOrThrow: jest.fn(({ where }: { where: { id: string } }) => {
          const found = txTransactions.get(where.id);
          if (!found) {
            return Promise.reject(new Error('Transaction not found'));
          }
          return Promise.resolve(hydrateTransaction(found));
        }),
        updateMany: jest.fn(
          ({
            where,
            data,
          }: {
            where: { id: string; status?: TransactionStatus };
            data: {
              status?: TransactionStatus;
              cancelReason?: string | null;
              cancelledBy?: string | null;
              cancelledAt?: Date | null;
            };
          }) => {
            const current = txTransactions.get(where.id);
            if (!current) return Promise.resolve({ count: 0 });
            if (where.status !== undefined && current.status !== where.status) {
              return Promise.resolve({ count: 0 });
            }
            txTransactions.set(where.id, {
              ...current,
              status: data.status ?? current.status,
              cancelReason:
                data.cancelReason !== undefined
                  ? data.cancelReason
                  : current.cancelReason,
              cancelledBy:
                data.cancelledBy !== undefined
                  ? data.cancelledBy
                  : current.cancelledBy,
              cancelledAt:
                data.cancelledAt !== undefined
                  ? data.cancelledAt
                  : current.cancelledAt,
            });
            return Promise.resolve({ count: 1 });
          },
        ),
        create: jest.fn(
          ({
            data,
          }: {
            data: {
              transactionNumber: string;
              idempotencyKey: string;
              userId: string;
              transactionDate: Date;
              subtotal: number;
              discount: number;
              totalAmount: number;
              paymentMethod: PaymentMethod;
              status: TransactionStatus;
              items: {
                create: Array<{
                  productId: string;
                  itemName: string;
                  quantity: number;
                  unitPrice: number;
                  subtotal: number;
                }>;
              };
            };
          }) => {
            const duplicateKey = Array.from(txTransactions.values()).some(
              (t) => t.idempotencyKey === data.idempotencyKey,
            );
            if (duplicateKey) {
              throw new Prisma.PrismaClientKnownRequestError(
                'Unique constraint failed on the fields: (`idempotency_key`)',
                {
                  code: 'P2002',
                  clientVersion: '6.0.0',
                  meta: { target: ['idempotency_key'] },
                },
              );
            }
            const id = randomUUID();
            const record: MockTransactionRecord = {
              id,
              transactionNumber: data.transactionNumber,
              idempotencyKey: data.idempotencyKey,
              userId: data.userId,
              transactionDate: data.transactionDate,
              subtotal: data.subtotal,
              discount: data.discount,
              totalAmount: data.totalAmount,
              paymentMethod: data.paymentMethod,
              status: data.status,
              cancelReason: null,
              cancelledBy: null,
              cancelledAt: null,
              items: data.items.create.map((item) => ({
                id: randomUUID(),
                transactionId: id,
                ...item,
              })),
            };
            txTransactions.set(id, record);
            return Promise.resolve(hydrateTransaction(record));
          },
        ),
      },
      stockMovement: {
        create: jest.fn(
          ({
            data,
          }: {
            data: {
              productId: string;
              userId: string;
              movementType: MovementType;
              quantityChange: number;
              stockAfter: number;
              referenceId?: string | null;
              notes?: string | null;
            };
          }) => {
            const entry: MockStockMovementRecord = {
              id: randomUUID(),
              productId: data.productId,
              userId: data.userId,
              movementType: data.movementType,
              quantityChange: data.quantityChange,
              stockAfter: data.stockAfter,
              referenceId: data.referenceId ?? null,
              notes: data.notes ?? null,
              createdAt: new Date(),
            };
            txMovements.push(entry);
            return Promise.resolve({ ...entry });
          },
        ),
        createMany: jest.fn(
          ({
            data,
          }: {
            data: Array<{
              productId: string;
              userId: string;
              movementType: MovementType;
              quantityChange: number;
              stockAfter: number;
              referenceId?: string | null;
              notes?: string | null;
            }>;
          }) => {
            for (const entry of data) {
              txMovements.push({
                id: randomUUID(),
                productId: entry.productId,
                userId: entry.userId,
                movementType: entry.movementType,
                quantityChange: entry.quantityChange,
                stockAfter: entry.stockAfter,
                referenceId: entry.referenceId ?? null,
                notes: entry.notes ?? null,
                createdAt: new Date(),
              });
            }
            return Promise.resolve({ count: data.length });
          },
        ),
      },
      $queryRaw: jest.fn(() => {
        sequenceCounter += BigInt(1);
        return Promise.resolve([{ nextval: sequenceCounter }]);
      }),
    });

    // Serialize transaction execution to mirror PostgreSQL row-level locking on products
    let txLock: Promise<void> = Promise.resolve();
    const prismaMock = {
      user: {
        findUnique: jest.fn(
          ({
            where,
            select,
          }: {
            where: { id?: string };
            select?: Record<string, boolean>;
          }) => {
            const found = where.id ? (usersById[where.id] ?? null) : null;
            if (!found || !select) return Promise.resolve(found);
            const out: Record<string, unknown> = {};
            for (const [k, enabled] of Object.entries(select)) {
              if (enabled) out[k] = found[k as keyof MockUserRecord];
            }
            return Promise.resolve(out);
          },
        ),
        findMany: jest.fn(
          ({
            where,
            select,
          }: {
            where?: { id?: { in?: string[] } };
            select?: Record<string, boolean>;
          }) => {
            const ids = where?.id?.in ?? Object.keys(usersById);
            const rows = ids
              .map((id) => usersById[id])
              .filter((u): u is MockUserRecord => Boolean(u))
              .map((u) => {
                if (!select) return { ...u };
                const out: Record<string, unknown> = {};
                for (const [k, enabled] of Object.entries(select)) {
                  if (enabled) out[k] = u[k as keyof MockUserRecord];
                }
                return out;
              });
            return Promise.resolve(rows);
          },
        ),
      },
      transaction: {
        findUnique: jest.fn(
          ({
            where,
          }: {
            where: { id?: string; idempotencyKey?: string };
          }) => {
            const found = where.id
              ? transactionsStore.get(where.id)
              : Array.from(transactionsStore.values()).find(
                  (t) => t.idempotencyKey === where.idempotencyKey,
                );
            return Promise.resolve(found ? hydrateTransaction(found) : null);
          },
        ),
        findMany: jest.fn(
          ({
            where,
            orderBy,
            skip = 0,
            take,
          }: {
            where?: Record<string, unknown>;
            orderBy?: { transactionDate?: 'asc' | 'desc' };
            skip?: number;
            take?: number;
          }) => {
            const filtered = Array.from(transactionsStore.values()).filter(
              (record) => matchesTransactionWhere(record, where),
            );
            const dir = orderBy?.transactionDate === 'asc' ? 1 : -1;
            filtered.sort(
              (a, b) =>
                (a.transactionDate.getTime() - b.transactionDate.getTime()) *
                dir,
            );
            const sliced =
              take !== undefined
                ? filtered.slice(skip, skip + take)
                : filtered.slice(skip);
            return Promise.resolve(sliced.map(hydrateTransaction));
          },
        ),
        count: jest.fn(({ where }: { where?: Record<string, unknown> }) => {
          const total = Array.from(transactionsStore.values()).filter(
            (record) => matchesTransactionWhere(record, where),
          ).length;
          return Promise.resolve(total);
        }),
      },
      $transaction: jest.fn(
        async <T>(cb: (tx: ReturnType<typeof buildTxDelegates>) => Promise<T>): Promise<T> => {
          const prev = txLock;
          let release!: () => void;
          txLock = new Promise<void>((resolve) => {
            release = resolve;
          });
          await prev;

          const txProducts = new Map<string, MockProductRecord>(
            Array.from(productsStore.entries()).map(([k, v]) => [k, { ...v }]),
          );
          const txTransactions = new Map<string, MockTransactionRecord>(
            Array.from(transactionsStore.entries()).map(([k, v]) => [
              k,
              { ...v, items: v.items.map((i) => ({ ...i })) },
            ]),
          );
          const txMovements = movementsStore.map((m) => ({ ...m }));

          try {
            const tx = buildTxDelegates(txProducts, txTransactions, txMovements);
            const result = await cb(tx);
            // Commit only if callback resolves without throwing
            productsStore = txProducts;
            transactionsStore = txTransactions;
            movementsStore = txMovements;
            return result;
          } finally {
            release();
          }
        },
      ),
    };

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              JWT_SECRET: 'test-transactions-http-jwt-secret',
              JWT_EXPIRES_IN: '7d',
              NODE_ENV: 'test',
            }),
          ],
        }),
        PrismaModule,
        AuthModule,
        TransactionsModule,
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
    productsStore = new Map([
      [
        PROD_OLI_ID,
        {
          id: PROD_OLI_ID,
          code: 'OLI-001',
          name: 'Oli Mesin Yamalube 1L',
          sellingPrice: 45000,
          stockQuantity: 10,
          isActive: true,
        },
      ],
      [
        PROD_BUSI_ID,
        {
          id: PROD_BUSI_ID,
          code: 'BUS-001',
          name: 'Busi NGK CPR8EA',
          sellingPrice: 20000,
          stockQuantity: 5,
          isActive: true,
        },
      ],
      [
        PROD_SINGLE_ID,
        {
          id: PROD_SINGLE_ID,
          code: 'AKI-001',
          name: 'Aki Kering GS Astra',
          sellingPrice: 250000,
          stockQuantity: 1,
          isActive: true,
        },
      ],
      [
        PROD_ZERO_ID,
        {
          id: PROD_ZERO_ID,
          code: 'REM-001',
          name: 'Kampas Rem Depan',
          sellingPrice: 35000,
          stockQuantity: 0,
          isActive: true,
        },
      ],
      [
        PROD_INACTIVE_ID,
        {
          id: PROD_INACTIVE_ID,
          code: 'OLI-OLD',
          name: 'Oli Lama Nonaktif',
          sellingPrice: 30000,
          stockQuantity: 8,
          isActive: false,
        },
      ],
    ]);
    transactionsStore = new Map();
    movementsStore = [];
    sequenceCounter = BigInt(0);
    failProductUpdateForId = null;

    ownerToken = await jwtService.signAsync({ sub: OWNER_ID, role: Role.OWNER });
    inactiveOwnerToken = await jwtService.signAsync({
      sub: INACTIVE_OWNER_ID,
      role: Role.OWNER,
    });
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

  it('creates transaction atomically (201) for KASIR and OWNER, computes subtotal/discount/total, decrements stock, and records JUAL stock movements', async () => {
    const idempKey = randomUUID();
    const res = await request(app.getHttpServer())
      .post('/api/transactions')
      .set('Authorization', `Bearer ${kasirToken}`)
      .set('Idempotency-Key', idempKey)
      .send({
        items: [
          { productId: PROD_BUSI_ID, quantity: 2 },
          { productId: PROD_OLI_ID, quantity: 1 },
          { productId: PROD_OLI_ID, quantity: 1 }, // duplicate merged -> qty 2
        ],
        discount: 10000,
        paymentMethod: PaymentMethod.TUNAI,
      })
      .expect(201);

    expect(res.headers['idempotent-replayed']).toBeUndefined();
    expect(res.body.data).toMatchObject({
      status: TransactionStatus.SELESAI,
      subtotal: 130000, // 2*45000 + 2*20000
      discount: 10000,
      totalAmount: 120000,
      paymentMethod: PaymentMethod.TUNAI,
      cancelReason: null,
      cancelledBy: null,
      cancelledAt: null,
      createdBy: { id: KASIR_ID, name: 'Budi Kasir' },
    });
    expect(res.body.data.transactionNumber).toMatch(/^TRX-\d{8}-000001$/);
    expect(res.body.data.createdBy).not.toHaveProperty('passwordHash');
    expect(res.body.data.items).toHaveLength(2);
    expect(res.body.data.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          productId: PROD_OLI_ID,
          itemName: 'Oli Mesin Yamalube 1L',
          quantity: 2,
          unitPrice: 45000,
          subtotal: 90000,
        }),
        expect.objectContaining({
          productId: PROD_BUSI_ID,
          itemName: 'Busi NGK CPR8EA',
          quantity: 2,
          unitPrice: 20000,
          subtotal: 40000,
        }),
      ]),
    );

    // Stock decremented atomically
    expect(productsStore.get(PROD_OLI_ID)?.stockQuantity).toBe(8);
    expect(productsStore.get(PROD_BUSI_ID)?.stockQuantity).toBe(3);

    // Stock movements recorded as JUAL with negative quantityChange, exact stockAfter, and referenceId
    expect(movementsStore).toHaveLength(2);
    expect(movementsStore).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          productId: PROD_OLI_ID,
          userId: KASIR_ID,
          movementType: MovementType.JUAL,
          quantityChange: -2,
          stockAfter: 8,
          referenceId: res.body.data.id,
          notes: `Penjualan ${res.body.data.transactionNumber}`,
        }),
        expect.objectContaining({
          productId: PROD_BUSI_ID,
          userId: KASIR_ID,
          movementType: MovementType.JUAL,
          quantityChange: -2,
          stockAfter: 3,
          referenceId: res.body.data.id,
          notes: `Penjualan ${res.body.data.transactionNumber}`,
        }),
      ]),
    );

    // OWNER can also create transaction with omitted discount (defaults to 0)
    const ownerRes = await request(app.getHttpServer())
      .post('/api/transactions')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        items: [{ productId: PROD_BUSI_ID, quantity: 3 }], // exact remaining stock -> 0
        paymentMethod: PaymentMethod.QRIS,
      })
      .expect(201);

    expect(ownerRes.body.data).toMatchObject({
      subtotal: 60000,
      discount: 0,
      totalAmount: 60000,
      paymentMethod: PaymentMethod.QRIS,
      createdBy: { id: OWNER_ID, name: 'Owner Bengkel' },
    });
    expect(productsStore.get(PROD_BUSI_ID)?.stockQuantity).toBe(0);
    expect(
      movementsStore.find(
        (m) => m.referenceId === ownerRes.body.data.id && m.productId === PROD_BUSI_ID,
      ),
    ).toMatchObject({
      quantityChange: -3,
      stockAfter: 0,
    });
  });

  it('rejects sale exceeding available stock (including zero stock and merged duplicate qty) with 409 INSUFFICIENT_STOCK and never makes stock negative', async () => {
    // 1. Direct qty > stock
    const overRes = await request(app.getHttpServer())
      .post('/api/transactions')
      .set('Authorization', `Bearer ${kasirToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        items: [{ productId: PROD_BUSI_ID, quantity: 6 }],
        paymentMethod: PaymentMethod.TUNAI,
      })
      .expect(409);

    expect(overRes.body.code).toBe(ErrorCode.INSUFFICIENT_STOCK);
    expect(overRes.body.message).toContain(PROD_BUSI_ID);
    expect(overRes.body.message).toContain('Tersedia 5');
    expect(productsStore.get(PROD_BUSI_ID)?.stockQuantity).toBe(5);
    expect(transactionsStore.size).toBe(0);
    expect(movementsStore).toHaveLength(0);

    // 2. Duplicate item lines whose combined qty exceeds stock (3 + 3 = 6 > 5)
    const dupOverRes = await request(app.getHttpServer())
      .post('/api/transactions')
      .set('Authorization', `Bearer ${kasirToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        items: [
          { productId: PROD_BUSI_ID, quantity: 3 },
          { productId: PROD_BUSI_ID, quantity: 3 },
        ],
        paymentMethod: PaymentMethod.TUNAI,
      })
      .expect(409);

    expect(dupOverRes.body.code).toBe(ErrorCode.INSUFFICIENT_STOCK);
    expect(productsStore.get(PROD_BUSI_ID)?.stockQuantity).toBe(5);

    // 3. Out-of-stock product (stock = 0)
    const zeroRes = await request(app.getHttpServer())
      .post('/api/transactions')
      .set('Authorization', `Bearer ${kasirToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        items: [{ productId: PROD_ZERO_ID, quantity: 1 }],
        paymentMethod: PaymentMethod.TUNAI,
      })
      .expect(409);

    expect(zeroRes.body.code).toBe(ErrorCode.INSUFFICIENT_STOCK);
    expect(zeroRes.body.message).toContain('Tersedia 0');
    expect(productsStore.get(PROD_ZERO_ID)?.stockQuantity).toBe(0);
    expect(transactionsStore.size).toBe(0);
    expect(movementsStore).toHaveLength(0);
  });

  it('rolls back first item stock decrement atomically when second item fails due to insufficient stock', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/transactions')
      .set('Authorization', `Bearer ${kasirToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        items: [
          { productId: PROD_OLI_ID, quantity: 2 }, // sufficient (10 >= 2)
          { productId: PROD_BUSI_ID, quantity: 99 }, // insufficient (5 < 99)
        ],
        paymentMethod: PaymentMethod.TRANSFER,
      })
      .expect(409);

    expect(res.body.code).toBe(ErrorCode.INSUFFICIENT_STOCK);
    expect(res.body.message).toContain(PROD_BUSI_ID);

    // First product stock MUST remain untouched (rolled back)
    expect(productsStore.get(PROD_OLI_ID)?.stockQuantity).toBe(10);
    expect(productsStore.get(PROD_BUSI_ID)?.stockQuantity).toBe(5);
    expect(transactionsStore.size).toBe(0);
    expect(movementsStore).toHaveLength(0);
  });

  it('allows only one of two concurrent purchases for stock=1 and never lets stock become negative', async () => {
    const [res1, res2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/transactions')
        .set('Authorization', `Bearer ${kasirToken}`)
        .set('Idempotency-Key', randomUUID())
        .send({
          items: [{ productId: PROD_SINGLE_ID, quantity: 1 }],
          paymentMethod: PaymentMethod.TUNAI,
        }),
      request(app.getHttpServer())
        .post('/api/transactions')
        .set('Authorization', `Bearer ${ownerToken}`)
        .set('Idempotency-Key', randomUUID())
        .send({
          items: [{ productId: PROD_SINGLE_ID, quantity: 1 }],
          paymentMethod: PaymentMethod.QRIS,
        }),
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const failed = res1.status === 409 ? res1 : res2;
    expect(failed.body.code).toBe(ErrorCode.INSUFFICIENT_STOCK);

    // Final stock must be 0, never negative, with exactly 1 transaction & 1 movement
    expect(productsStore.get(PROD_SINGLE_ID)?.stockQuantity).toBe(0);
    expect(transactionsStore.size).toBe(1);
    expect(movementsStore).toHaveLength(1);
    expect(movementsStore[0]).toMatchObject({
      productId: PROD_SINGLE_ID,
      movementType: MovementType.JUAL,
      quantityChange: -1,
      stockAfter: 0,
    });
  });

  it('replays same transaction with 200 and Idempotent-Replayed header without double-decrementing stock, and rejects different user with 409', async () => {
    const sharedKey = randomUUID();

    const first = await request(app.getHttpServer())
      .post('/api/transactions')
      .set('Authorization', `Bearer ${kasirToken}`)
      .set('Idempotency-Key', sharedKey)
      .send({
        items: [{ productId: PROD_OLI_ID, quantity: 3 }],
        discount: 5000,
        paymentMethod: PaymentMethod.TUNAI,
      })
      .expect(201);

    const replay = await request(app.getHttpServer())
      .post('/api/transactions')
      .set('Authorization', `Bearer ${kasirToken}`)
      .set('Idempotency-Key', sharedKey)
      .send({
        items: [{ productId: PROD_OLI_ID, quantity: 3 }],
        discount: 5000,
        paymentMethod: PaymentMethod.TUNAI,
      })
      .expect(200);

    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect(replay.body.data.id).toBe(first.body.data.id);
    expect(replay.body.data.transactionNumber).toBe(
      first.body.data.transactionNumber,
    );
    expect(productsStore.get(PROD_OLI_ID)?.stockQuantity).toBe(7);
    expect(transactionsStore.size).toBe(1);
    expect(movementsStore).toHaveLength(1);

    // Different user reusing same Idempotency-Key -> 409 IDEMPOTENCY_KEY_CONFLICT
    const conflict = await request(app.getHttpServer())
      .post('/api/transactions')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('Idempotency-Key', sharedKey)
      .send({
        items: [{ productId: PROD_OLI_ID, quantity: 1 }],
        paymentMethod: PaymentMethod.TUNAI,
      })
      .expect(409);

    expect(conflict.body.code).toBe(ErrorCode.IDEMPOTENCY_KEY_CONFLICT);
    expect(productsStore.get(PROD_OLI_ID)?.stockQuantity).toBe(7);
  });

  it('keeps price snapshot immutable after product sellingPrice changes', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/transactions')
      .set('Authorization', `Bearer ${kasirToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        items: [{ productId: PROD_OLI_ID, quantity: 2 }],
        paymentMethod: PaymentMethod.TUNAI,
      })
      .expect(201);

    // Mutate product sellingPrice after transaction saved
    const current = productsStore.get(PROD_OLI_ID)!;
    productsStore.set(PROD_OLI_ID, { ...current, sellingPrice: 60000 });

    const saved = transactionsStore.get(res.body.data.id)!;
    expect(saved.items[0].unitPrice).toBe(45000);
    expect(saved.subtotal).toBe(90000);
    expect(saved.totalAmount).toBe(90000);
  });

  it('validates per-transaction discount bounds (rejects discount > subtotal, allows discount === subtotal)', async () => {
    const tooHigh = await request(app.getHttpServer())
      .post('/api/transactions')
      .set('Authorization', `Bearer ${kasirToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        items: [{ productId: PROD_OLI_ID, quantity: 1 }], // subtotal 45000
        discount: 45001,
        paymentMethod: PaymentMethod.TUNAI,
      })
      .expect(400);

    expect(tooHigh.body).toEqual({
      message: 'Diskon tidak boleh melebihi subtotal',
      code: ErrorCode.VALIDATION_ERROR,
    });
    expect(productsStore.get(PROD_OLI_ID)?.stockQuantity).toBe(10);
    expect(transactionsStore.size).toBe(0);

    const exactSubtotal = await request(app.getHttpServer())
      .post('/api/transactions')
      .set('Authorization', `Bearer ${kasirToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        items: [{ productId: PROD_OLI_ID, quantity: 1 }],
        discount: 45000,
        paymentMethod: PaymentMethod.TUNAI,
      })
      .expect(201);

    expect(exactSubtotal.body.data).toMatchObject({
      subtotal: 45000,
      discount: 45000,
      totalAmount: 0,
    });
  });

  it('rejects missing product (404 NOT_FOUND) and inactive product (422 PRODUCT_INACTIVE) without modifying stock', async () => {
    const notFound = await request(app.getHttpServer())
      .post('/api/transactions')
      .set('Authorization', `Bearer ${kasirToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        items: [
          { productId: PROD_OLI_ID, quantity: 1 },
          { productId: UNKNOWN_PRODUCT_ID, quantity: 1 },
        ],
        paymentMethod: PaymentMethod.TUNAI,
      })
      .expect(404);

    expect(notFound.body.code).toBe(ErrorCode.NOT_FOUND);
    expect(productsStore.get(PROD_OLI_ID)?.stockQuantity).toBe(10);

    const inactive = await request(app.getHttpServer())
      .post('/api/transactions')
      .set('Authorization', `Bearer ${kasirToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        items: [
          { productId: PROD_OLI_ID, quantity: 1 },
          { productId: PROD_INACTIVE_ID, quantity: 1 },
        ],
        paymentMethod: PaymentMethod.TUNAI,
      })
      .expect(422);

    expect(inactive.body).toEqual({
      message: 'Barang Oli Lama Nonaktif sedang nonaktif',
      code: ErrorCode.PRODUCT_INACTIVE,
    });
    expect(productsStore.get(PROD_OLI_ID)?.stockQuantity).toBe(10);
    expect(productsStore.get(PROD_INACTIVE_ID)?.stockQuantity).toBe(8);
    expect(transactionsStore.size).toBe(0);
    expect(movementsStore).toHaveLength(0);
  });

  it('rejects missing or invalid Idempotency-Key header with 400 IDEMPOTENCY_KEY_REQUIRED', async () => {
    const missing = await request(app.getHttpServer())
      .post('/api/transactions')
      .set('Authorization', `Bearer ${kasirToken}`)
      .send({
        items: [{ productId: PROD_OLI_ID, quantity: 1 }],
        paymentMethod: PaymentMethod.TUNAI,
      })
      .expect(400);
    expect(missing.body.code).toBe(ErrorCode.IDEMPOTENCY_KEY_REQUIRED);

    const invalid = await request(app.getHttpServer())
      .post('/api/transactions')
      .set('Authorization', `Bearer ${kasirToken}`)
      .set('Idempotency-Key', 'not-a-valid-uuid')
      .send({
        items: [{ productId: PROD_OLI_ID, quantity: 1 }],
        paymentMethod: PaymentMethod.TUNAI,
      })
      .expect(400);
    expect(invalid.body.code).toBe(ErrorCode.IDEMPOTENCY_KEY_REQUIRED);
  });

  it('rejects invalid DTO payloads, coerced primitives, and forbidden client-supplied fields with 400 VALIDATION_ERROR', async () => {
    const validBase = {
      items: [{ productId: PROD_OLI_ID, quantity: 1 }],
      paymentMethod: PaymentMethod.TUNAI,
    };

    const invalidPayloads: Record<string, unknown>[] = [
      { ...validBase, items: [] },
      { ...validBase, items: 'not-array' },
      { ...validBase, items: [null] },
      { ...validBase, items: [{ productId: 'bad-uuid', quantity: 1 }] },
      { ...validBase, items: [{ productId: PROD_OLI_ID, quantity: 0 }] },
      { ...validBase, items: [{ productId: PROD_OLI_ID, quantity: -2 }] },
      { ...validBase, items: [{ productId: PROD_OLI_ID, quantity: 1.5 }] },
      { ...validBase, items: [{ productId: PROD_OLI_ID, quantity: '2' }] },
      { ...validBase, items: [{ productId: PROD_OLI_ID, quantity: true }] },
      {
        ...validBase,
        items: Array.from({ length: 51 }, () => ({
          productId: PROD_OLI_ID,
          quantity: 1,
        })),
      },
      { ...validBase, discount: -100 },
      { ...validBase, discount: 100.5 },
      { ...validBase, discount: '5000' },
      { ...validBase, discount: true },
      { ...validBase, discount: '' },
      { ...validBase, discount: null },
      { ...validBase, paymentMethod: 'BITCOIN' },
      // Client must not supply calculated or server-owned fields (SRS 7.5)
      { ...validBase, subtotal: 1000 },
      { ...validBase, totalAmount: 1000 },
      { ...validBase, status: TransactionStatus.SELESAI },
      { ...validBase, transactionNumber: 'TRX-FAKE-000001' },
      { ...validBase, userId: OWNER_ID },
      {
        ...validBase,
        items: [{ productId: PROD_OLI_ID, quantity: 1, unitPrice: 1 }],
      },
      {
        ...validBase,
        items: [{ productId: PROD_OLI_ID, quantity: 1, itemName: 'Hack' }],
      },
    ];

    for (const payload of invalidPayloads) {
      const res = await request(app.getHttpServer())
        .post('/api/transactions')
        .set('Authorization', `Bearer ${kasirToken}`)
        .set('Idempotency-Key', randomUUID())
        .send(payload)
        .expect(400);

      expect(res.body.code).toBe(ErrorCode.VALIDATION_ERROR);
    }

    expect(productsStore.get(PROD_OLI_ID)?.stockQuantity).toBe(10);
    expect(transactionsStore.size).toBe(0);
    expect(movementsStore).toHaveLength(0);
  });

  it('rejects unauthenticated (401 UNAUTHORIZED) and inactive user (403 USER_INACTIVE)', async () => {
    const unauth = await request(app.getHttpServer())
      .post('/api/transactions')
      .set('Idempotency-Key', randomUUID())
      .send({
        items: [{ productId: PROD_OLI_ID, quantity: 1 }],
        paymentMethod: PaymentMethod.TUNAI,
      })
      .expect(401);
    expect(unauth.body.code).toBe(ErrorCode.UNAUTHORIZED);

    const inactive = await request(app.getHttpServer())
      .post('/api/transactions')
      .set('Authorization', `Bearer ${inactiveToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        items: [{ productId: PROD_OLI_ID, quantity: 1 }],
        paymentMethod: PaymentMethod.TUNAI,
      })
      .expect(403);
    expect(inactive.body.code).toBe(ErrorCode.USER_INACTIVE);
  });

  describe('GET /api/transactions & GET /api/transactions/:id', () => {
    const TX_1_ID = 'aaaa1111-1111-4111-8111-111111111111';
    const TX_2_ID = 'aaaa2222-2222-4222-8222-222222222222';
    const TX_3_ID = 'aaaa3333-3333-4333-8333-333333333333';
    const TX_4_ID = 'aaaa4444-4444-4444-8444-444444444444';

    const seedTransactions = () => {
      transactionsStore = new Map<string, MockTransactionRecord>([
        [
          TX_1_ID,
          {
            id: TX_1_ID,
            transactionNumber: 'TRX-20261201-000001',
            idempotencyKey: randomUUID(),
            userId: KASIR_ID,
            // 2026-12-01 23:59:59.999 WIB -> batas akhir 2026-12-01 WIB
            transactionDate: new Date('2026-12-01T16:59:59.999Z'),
            subtotal: 90000,
            discount: 5000,
            totalAmount: 85000,
            paymentMethod: PaymentMethod.TUNAI,
            status: TransactionStatus.SELESAI,
            cancelReason: null,
            cancelledBy: null,
            cancelledAt: null,
            items: [
              {
                id: 'bbbb1111-1111-4111-8111-111111111111',
                transactionId: TX_1_ID,
                productId: PROD_OLI_ID,
                itemName: 'Oli Mesin Yamalube 1L',
                quantity: 2,
                unitPrice: 45000,
                subtotal: 90000,
              },
            ],
          },
        ],
        [
          TX_2_ID,
          {
            id: TX_2_ID,
            transactionNumber: 'TRX-20261202-000002',
            idempotencyKey: randomUUID(),
            userId: OWNER_ID,
            // 2026-12-02 00:00:00.000 WIB -> batas awal 2026-12-02 WIB
            transactionDate: new Date('2026-12-01T17:00:00.000Z'),
            subtotal: 40000,
            discount: 0,
            totalAmount: 40000,
            paymentMethod: PaymentMethod.QRIS,
            status: TransactionStatus.SELESAI,
            cancelReason: null,
            cancelledBy: null,
            cancelledAt: null,
            items: [
              {
                id: 'bbbb2222-2222-4222-8222-222222222222',
                transactionId: TX_2_ID,
                productId: PROD_BUSI_ID,
                itemName: 'Busi NGK CPR8EA',
                quantity: 2,
                unitPrice: 20000,
                subtotal: 40000,
              },
            ],
          },
        ],
        [
          TX_3_ID,
          {
            id: TX_3_ID,
            transactionNumber: 'TRX-20261203-000003',
            idempotencyKey: randomUUID(),
            userId: KASIR_ID,
            // 2026-12-03 10:00:00.000 WIB
            transactionDate: new Date('2026-12-03T03:00:00.000Z'),
            subtotal: 250000,
            discount: 10000,
            totalAmount: 240000,
            paymentMethod: PaymentMethod.TRANSFER,
            status: TransactionStatus.DIBATALKAN,
            cancelReason: 'Pelanggan batal ganti aki',
            cancelledBy: OWNER_ID,
            cancelledAt: new Date('2026-12-03T04:00:00.000Z'),
            items: [
              {
                id: 'bbbb3333-3333-4333-8333-333333333333',
                transactionId: TX_3_ID,
                productId: PROD_SINGLE_ID,
                itemName: 'Aki Kering GS Astra',
                quantity: 1,
                unitPrice: 250000,
                subtotal: 250000,
              },
            ],
          },
        ],
        [
          TX_4_ID,
          {
            id: TX_4_ID,
            transactionNumber: 'TRX-20261205-000004',
            idempotencyKey: randomUUID(),
            userId: INACTIVE_USER_ID,
            // 2026-12-05 14:30:00.000 WIB
            transactionDate: new Date('2026-12-05T07:30:00.000Z'),
            subtotal: 65000,
            discount: 0,
            totalAmount: 65000,
            paymentMethod: PaymentMethod.QRIS,
            status: TransactionStatus.SELESAI,
            cancelReason: null,
            cancelledBy: null,
            cancelledAt: null,
            items: [
              {
                id: 'bbbb4444-4444-4444-8444-444444444444',
                transactionId: TX_4_ID,
                productId: PROD_OLI_ID,
                itemName: 'Oli Mesin Yamalube 1L',
                quantity: 1,
                unitPrice: 45000,
                subtotal: 45000,
              },
              {
                id: 'bbbb4444-4444-4444-8444-444444444445',
                transactionId: TX_4_ID,
                productId: PROD_BUSI_ID,
                itemName: 'Busi NGK CPR8EA',
                quantity: 1,
                unitPrice: 20000,
                subtotal: 20000,
              },
            ],
          },
        ],
      ]);
    };

    beforeEach(() => {
      seedTransactions();
    });

    it('GET /api/transactions returns paginated history newest-first for OWNER and KASIR with items, createdBy, and resolved cancelledBy', async () => {
      for (const token of [ownerToken, kasirToken]) {
        const res = await request(app.getHttpServer())
          .get('/api/transactions')
          .set('Authorization', `Bearer ${token}`)
          .expect(200);

        expect(res.body.meta).toEqual({
          page: 1,
          limit: 20,
          total: 4,
          totalPages: 1,
        });
        expect(res.body.data.map((t: { id: string }) => t.id)).toEqual([
          TX_4_ID,
          TX_3_ID,
          TX_2_ID,
          TX_1_ID,
        ]);

        // Ensure cancelled transaction resolves cancelledBy name & no internal/sensitive fields leak
        const cancelled = res.body.data.find(
          (t: { id: string }) => t.id === TX_3_ID,
        );
        expect(cancelled).toMatchObject({
          transactionNumber: 'TRX-20261203-000003',
          status: TransactionStatus.DIBATALKAN,
          cancelReason: 'Pelanggan batal ganti aki',
          cancelledBy: { id: OWNER_ID, name: 'Owner Bengkel' },
          createdBy: { id: KASIR_ID, name: 'Budi Kasir' },
        });
        expect(cancelled).not.toHaveProperty('idempotencyKey');
        expect(cancelled.createdBy).not.toHaveProperty('passwordHash');
        expect(cancelled.items).toHaveLength(1);
      }
    });

    it('GET /api/transactions filters by search (transaction number, case-insensitive & trimmed)', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/transactions')
        .set('Authorization', `Bearer ${kasirToken}`)
        .query({ search: '  trx-20261202  ' })
        .expect(200);

      expect(res.body.meta.total).toBe(1);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].id).toBe(TX_2_ID);

      // Partial suffix match
      const partial = await request(app.getHttpServer())
        .get('/api/transactions')
        .set('Authorization', `Bearer ${ownerToken}`)
        .query({ search: '000004' })
        .expect(200);

      expect(partial.body.data.map((t: { id: string }) => t.id)).toEqual([
        TX_4_ID,
      ]);
    });

    it('GET /api/transactions filters by WIB date boundaries (startDate and endDate)', async () => {
      // Exact WIB day 2026-12-01 includes 16:59:59.999Z (TX_1) and excludes 17:00:00.000Z (TX_2)
      const day1 = await request(app.getHttpServer())
        .get('/api/transactions')
        .set('Authorization', `Bearer ${kasirToken}`)
        .query({ startDate: '2026-12-01', endDate: '2026-12-01' })
        .expect(200);

      expect(day1.body.data.map((t: { id: string }) => t.id)).toEqual([TX_1_ID]);

      // Exact WIB day 2026-12-02 includes 17:00:00.000Z (TX_2)
      const day2 = await request(app.getHttpServer())
        .get('/api/transactions')
        .set('Authorization', `Bearer ${kasirToken}`)
        .query({ startDate: '2026-12-02', endDate: '2026-12-02' })
        .expect(200);

      expect(day2.body.data.map((t: { id: string }) => t.id)).toEqual([TX_2_ID]);

      // Open-ended startDate and endDate
      const fromDec3 = await request(app.getHttpServer())
        .get('/api/transactions')
        .set('Authorization', `Bearer ${ownerToken}`)
        .query({ startDate: '2026-12-03' })
        .expect(200);

      expect(fromDec3.body.data.map((t: { id: string }) => t.id)).toEqual([
        TX_4_ID,
        TX_3_ID,
      ]);

      const untilDec2 = await request(app.getHttpServer())
        .get('/api/transactions')
        .set('Authorization', `Bearer ${ownerToken}`)
        .query({ endDate: '2026-12-02' })
        .expect(200);

      expect(untilDec2.body.data.map((t: { id: string }) => t.id)).toEqual([
        TX_2_ID,
        TX_1_ID,
      ]);
    });

    it('GET /api/transactions filters by status, paymentMethod, combined criteria, and pagination', async () => {
      const cancelled = await request(app.getHttpServer())
        .get('/api/transactions')
        .set('Authorization', `Bearer ${ownerToken}`)
        .query({ status: TransactionStatus.DIBATALKAN })
        .expect(200);
      expect(cancelled.body.data.map((t: { id: string }) => t.id)).toEqual([
        TX_3_ID,
      ]);

      const qris = await request(app.getHttpServer())
        .get('/api/transactions')
        .set('Authorization', `Bearer ${kasirToken}`)
        .query({ paymentMethod: PaymentMethod.QRIS })
        .expect(200);
      expect(qris.body.data.map((t: { id: string }) => t.id)).toEqual([
        TX_4_ID,
        TX_2_ID,
      ]);

      // Combined filters: search + date range + status + paymentMethod
      const combined = await request(app.getHttpServer())
        .get('/api/transactions')
        .set('Authorization', `Bearer ${kasirToken}`)
        .query({
          search: 'TRX-202612',
          startDate: '2026-12-02',
          endDate: '2026-12-05',
          status: TransactionStatus.SELESAI,
          paymentMethod: PaymentMethod.QRIS,
          page: 2,
          limit: 1,
        })
        .expect(200);

      expect(combined.body.meta).toEqual({
        page: 2,
        limit: 1,
        total: 2,
        totalPages: 2,
      });
      expect(combined.body.data.map((t: { id: string }) => t.id)).toEqual([
        TX_2_ID,
      ]);

      // No matching results -> empty data, total=0, totalPages=1
      const empty = await request(app.getHttpServer())
        .get('/api/transactions')
        .set('Authorization', `Bearer ${ownerToken}`)
        .query({ search: 'TRX-99999999' })
        .expect(200);
      expect(empty.body).toEqual({
        data: [],
        meta: { page: 1, limit: 20, total: 0, totalPages: 1 },
      });
    });

    it('GET /api/transactions rejects invalid query params and inverted date range with 400 VALIDATION_ERROR', async () => {
      const invalidQueries: Array<Record<string, string>> = [
        { status: 'PENDING' },
        { paymentMethod: 'CRYPTO' },
        { startDate: '2026-02-30' },
        { endDate: 'not-a-date' },
        { startDate: '2026-12-05', endDate: '2026-12-01' },
        { page: '0' },
        { limit: '101' },
        { unknownParam: 'forbidden' },
      ];

      for (const query of invalidQueries) {
        const res = await request(app.getHttpServer())
          .get('/api/transactions')
          .set('Authorization', `Bearer ${ownerToken}`)
          .query(query)
          .expect(400);

        expect(res.body.code).toBe(ErrorCode.VALIDATION_ERROR);
      }
    });

    it('GET /api/transactions/:id returns full detail (rincian items + pencatat createdBy) for OWNER and KASIR, including historical snapshots and inactive recorder', async () => {
      // Mutate product sellingPrice to ensure GET /:id still returns snapshot unitPrice
      const currentOli = productsStore.get(PROD_OLI_ID)!;
      productsStore.set(PROD_OLI_ID, { ...currentOli, sellingPrice: 99000 });

      for (const token of [ownerToken, kasirToken]) {
        const res = await request(app.getHttpServer())
          .get(`/api/transactions/${TX_4_ID}`)
          .set('Authorization', `Bearer ${token}`)
          .expect(200);

        expect(res.body.data).toEqual({
          id: TX_4_ID,
          transactionNumber: 'TRX-20261205-000004',
          transactionDate: '2026-12-05T07:30:00.000Z',
          status: TransactionStatus.SELESAI,
          subtotal: 65000,
          discount: 0,
          totalAmount: 65000,
          paymentMethod: PaymentMethod.QRIS,
          cancelReason: null,
          cancelledBy: null,
          cancelledAt: null,
          items: [
            {
              id: 'bbbb4444-4444-4444-8444-444444444444',
              productId: PROD_OLI_ID,
              itemName: 'Oli Mesin Yamalube 1L',
              quantity: 1,
              unitPrice: 45000,
              subtotal: 45000,
            },
            {
              id: 'bbbb4444-4444-4444-8444-444444444445',
              productId: PROD_BUSI_ID,
              itemName: 'Busi NGK CPR8EA',
              quantity: 1,
              unitPrice: 20000,
              subtotal: 20000,
            },
          ],
          createdBy: {
            id: INACTIVE_USER_ID,
            name: 'Kasir Nonaktif',
          },
        });
        expect(res.body.data).not.toHaveProperty('idempotencyKey');
        expect(res.body.data.createdBy).not.toHaveProperty('passwordHash');
      }
    });

    it('GET /api/transactions/:id returns cancellation metadata (cancelReason, cancelledAt, resolved cancelledBy) for DIBATALKAN transaction', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/transactions/${TX_3_ID}`)
        .set('Authorization', `Bearer ${kasirToken}`)
        .expect(200);

      expect(res.body.data).toMatchObject({
        id: TX_3_ID,
        transactionNumber: 'TRX-20261203-000003',
        status: TransactionStatus.DIBATALKAN,
        cancelReason: 'Pelanggan batal ganti aki',
        cancelledBy: { id: OWNER_ID, name: 'Owner Bengkel' },
        cancelledAt: '2026-12-03T04:00:00.000Z',
        createdBy: { id: KASIR_ID, name: 'Budi Kasir' },
      });
      expect(res.body.data.items).toEqual([
        {
          id: 'bbbb3333-3333-4333-8333-333333333333',
          productId: PROD_SINGLE_ID,
          itemName: 'Aki Kering GS Astra',
          quantity: 1,
          unitPrice: 250000,
          subtotal: 250000,
        },
      ]);
    });

    it('GET /api/transactions/:id returns 404 NOT_FOUND for unknown UUID and 400 VALIDATION_ERROR for invalid UUID', async () => {
      const notFound = await request(app.getHttpServer())
        .get(`/api/transactions/${UNKNOWN_TRANSACTION_ID}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(404);

      expect(notFound.body).toEqual({
        message: 'Transaksi tidak ditemukan',
        code: ErrorCode.NOT_FOUND,
      });

      const invalidUuid = await request(app.getHttpServer())
        .get('/api/transactions/not-a-uuid')
        .set('Authorization', `Bearer ${kasirToken}`)
        .expect(400);

      expect(invalidUuid.body.code).toBe(ErrorCode.VALIDATION_ERROR);
    });

    it('GET /api/transactions and GET /api/transactions/:id reject unauthenticated (401) and inactive user (403 USER_INACTIVE)', async () => {
      const listUnauth = await request(app.getHttpServer())
        .get('/api/transactions')
        .expect(401);
      expect(listUnauth.body.code).toBe(ErrorCode.UNAUTHORIZED);

      const listInactive = await request(app.getHttpServer())
        .get('/api/transactions')
        .set('Authorization', `Bearer ${inactiveToken}`)
        .expect(403);
      expect(listInactive.body.code).toBe(ErrorCode.USER_INACTIVE);

      const detailUnauth = await request(app.getHttpServer())
        .get(`/api/transactions/${TX_1_ID}`)
        .expect(401);
      expect(detailUnauth.body.code).toBe(ErrorCode.UNAUTHORIZED);

      const detailInactive = await request(app.getHttpServer())
        .get(`/api/transactions/${TX_1_ID}`)
        .set('Authorization', `Bearer ${inactiveToken}`)
        .expect(403);
      expect(detailInactive.body.code).toBe(ErrorCode.USER_INACTIVE);
    });
  });

  describe('POST /api/transactions/:id/cancel', () => {
    const createSale = async (
      items: Array<{ productId: string; quantity: number }>,
      discount = 0,
    ) => {
      const res = await request(app.getHttpServer())
        .post('/api/transactions')
        .set('Authorization', `Bearer ${kasirToken}`)
        .set('Idempotency-Key', randomUUID())
        .send({
          items,
          discount,
          paymentMethod: PaymentMethod.TUNAI,
        })
        .expect(201);
      return res.body.data as {
        id: string;
        transactionNumber: string;
        items: Array<{ productId: string; quantity: number }>;
      };
    };

    it('OWNER cancels a SELESAI transaction: sets status DIBATALKAN, records trimmed reason/user/timestamp, restores stock, logs BATAL movements, and keeps transaction record intact', async () => {
      const created = await createSale(
        [
          { productId: PROD_OLI_ID, quantity: 3 }, // 10 -> 7
          { productId: PROD_BUSI_ID, quantity: 2 }, // 5 -> 3
        ],
        5000,
      );

      expect(productsStore.get(PROD_OLI_ID)?.stockQuantity).toBe(7);
      expect(productsStore.get(PROD_BUSI_ID)?.stockQuantity).toBe(3);

      const beforeCancel = Date.now();
      const cancelRes = await request(app.getHttpServer())
        .post(`/api/transactions/${created.id}/cancel`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ reason: '  Pelanggan salah pilih oli  ' })
        .expect(200);
      const afterCancel = Date.now();

      expect(cancelRes.body.data).toMatchObject({
        id: created.id,
        transactionNumber: created.transactionNumber,
        status: TransactionStatus.DIBATALKAN,
        cancelReason: 'Pelanggan salah pilih oli',
        cancelledBy: { id: OWNER_ID, name: 'Owner Bengkel' },
        createdBy: { id: KASIR_ID, name: 'Budi Kasir' },
      });
      expect(cancelRes.body.data).not.toHaveProperty('idempotencyKey');
      expect(cancelRes.body.data.createdBy).not.toHaveProperty('passwordHash');

      const cancelledAtMs = new Date(cancelRes.body.data.cancelledAt).getTime();
      expect(Number.isNaN(cancelledAtMs)).toBe(false);
      expect(cancelledAtMs).toBeGreaterThanOrEqual(beforeCancel);
      expect(cancelledAtMs).toBeLessThanOrEqual(afterCancel);

      // Stock restored exactly to pre-sale levels
      expect(productsStore.get(PROD_OLI_ID)?.stockQuantity).toBe(10);
      expect(productsStore.get(PROD_BUSI_ID)?.stockQuantity).toBe(5);

      // BATAL stock movements recorded with positive quantityChange, stockAfter, referenceId, userId, and trimmed reason
      const batalMovements = movementsStore.filter(
        (m) => m.movementType === MovementType.BATAL,
      );
      expect(batalMovements).toHaveLength(2);
      expect(batalMovements).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            productId: PROD_OLI_ID,
            userId: OWNER_ID,
            movementType: MovementType.BATAL,
            quantityChange: 3,
            stockAfter: 10,
            referenceId: created.id,
            notes: 'Pelanggan salah pilih oli',
          }),
          expect.objectContaining({
            productId: PROD_BUSI_ID,
            userId: OWNER_ID,
            movementType: MovementType.BATAL,
            quantityChange: 2,
            stockAfter: 5,
            referenceId: created.id,
            notes: 'Pelanggan salah pilih oli',
          }),
        ]),
      );

      // Transaction is never deleted and reflects DIBATALKAN via GET /:id
      const detailRes = await request(app.getHttpServer())
        .get(`/api/transactions/${created.id}`)
        .set('Authorization', `Bearer ${kasirToken}`)
        .expect(200);
      expect(detailRes.body.data).toMatchObject({
        id: created.id,
        status: TransactionStatus.DIBATALKAN,
        cancelReason: 'Pelanggan salah pilih oli',
        cancelledBy: { id: OWNER_ID, name: 'Owner Bengkel' },
      });
    });

    it('restores stock even when a sold product has since been deactivated (isActive = false)', async () => {
      const created = await createSale([
        { productId: PROD_OLI_ID, quantity: 4 }, // 10 -> 6
      ]);

      // Deactivate product after the sale
      const prod = productsStore.get(PROD_OLI_ID)!;
      productsStore.set(PROD_OLI_ID, { ...prod, isActive: false });

      const cancelRes = await request(app.getHttpServer())
        .post(`/api/transactions/${created.id}/cancel`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ reason: 'Produk diretur pelanggan' })
        .expect(200);

      expect(cancelRes.body.data.status).toBe(TransactionStatus.DIBATALKAN);
      expect(productsStore.get(PROD_OLI_ID)?.stockQuantity).toBe(10);
      expect(
        movementsStore.filter(
          (m) =>
            m.referenceId === created.id &&
            m.movementType === MovementType.BATAL,
        ),
      ).toHaveLength(1);
    });

    it('enforces single cancellation (hanya sekali): rejects second sequential cancel and concurrent double-cancel with 409 TRANSACTION_ALREADY_CANCELLED without double-restoring stock', async () => {
      // 1. Sequential second cancel
      const txSeq = await createSale([{ productId: PROD_OLI_ID, quantity: 3 }]); // 10 -> 7
      const firstCancel = await request(app.getHttpServer())
        .post(`/api/transactions/${txSeq.id}/cancel`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ reason: 'Pembatalan pertama sah' })
        .expect(200);

      expect(productsStore.get(PROD_OLI_ID)?.stockQuantity).toBe(10);

      const secondCancel = await request(app.getHttpServer())
        .post(`/api/transactions/${txSeq.id}/cancel`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ reason: 'Percobaan pembatalan kedua' })
        .expect(409);

      expect(secondCancel.body).toEqual({
        message: 'Transaksi sudah dibatalkan sebelumnya',
        code: ErrorCode.TRANSACTION_ALREADY_CANCELLED,
      });
      // Stock and original cancellation metadata remain unchanged
      expect(productsStore.get(PROD_OLI_ID)?.stockQuantity).toBe(10);
      expect(transactionsStore.get(txSeq.id)?.cancelReason).toBe(
        'Pembatalan pertama sah',
      );
      expect(transactionsStore.get(txSeq.id)?.cancelledAt?.toISOString()).toBe(
        firstCancel.body.data.cancelledAt,
      );
      expect(
        movementsStore.filter(
          (m) =>
            m.referenceId === txSeq.id && m.movementType === MovementType.BATAL,
        ),
      ).toHaveLength(1);

      // 2. Concurrent double-cancel race
      const txRace = await createSale([{ productId: PROD_BUSI_ID, quantity: 2 }]); // 5 -> 3
      const [r1, r2] = await Promise.all([
        request(app.getHttpServer())
          .post(`/api/transactions/${txRace.id}/cancel`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ reason: 'Klik batal pertama' }),
        request(app.getHttpServer())
          .post(`/api/transactions/${txRace.id}/cancel`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ reason: 'Klik batal ganda bersamaan' }),
      ]);

      expect([r1.status, r2.status].sort((a, b) => a - b)).toEqual([200, 409]);
      const conflictRes = r1.status === 409 ? r1 : r2;
      expect(conflictRes.body.code).toBe(
        ErrorCode.TRANSACTION_ALREADY_CANCELLED,
      );
      // Stock restored exactly ONCE (3 -> 5, NOT 7) and only 1 BATAL movement logged
      expect(productsStore.get(PROD_BUSI_ID)?.stockQuantity).toBe(5);
      expect(
        movementsStore.filter(
          (m) =>
            m.referenceId === txRace.id &&
            m.movementType === MovementType.BATAL,
        ),
      ).toHaveLength(1);
    });

    it('enforces Owner-only access: KASIR gets 403 FORBIDDEN, unauthenticated gets 401 UNAUTHORIZED, inactive OWNER gets 403 USER_INACTIVE', async () => {
      const created = await createSale([{ productId: PROD_OLI_ID, quantity: 2 }]); // 10 -> 8

      const kasirRes = await request(app.getHttpServer())
        .post(`/api/transactions/${created.id}/cancel`)
        .set('Authorization', `Bearer ${kasirToken}`)
        .send({ reason: 'Kasir mencoba membatalkan' })
        .expect(403);
      expect(kasirRes.body.code).toBe(ErrorCode.FORBIDDEN);

      const unauthRes = await request(app.getHttpServer())
        .post(`/api/transactions/${created.id}/cancel`)
        .send({ reason: 'Tanpa autentikasi' })
        .expect(401);
      expect(unauthRes.body.code).toBe(ErrorCode.UNAUTHORIZED);

      const inactiveOwnerRes = await request(app.getHttpServer())
        .post(`/api/transactions/${created.id}/cancel`)
        .set('Authorization', `Bearer ${inactiveOwnerToken}`)
        .send({ reason: 'Owner nonaktif membatalkan' })
        .expect(403);
      expect(inactiveOwnerRes.body.code).toBe(ErrorCode.USER_INACTIVE);

      // Transaction and stock remain untouched
      expect(transactionsStore.get(created.id)?.status).toBe(
        TransactionStatus.SELESAI,
      );
      expect(productsStore.get(PROD_OLI_ID)?.stockQuantity).toBe(8);
      expect(
        movementsStore.filter((m) => m.movementType === MovementType.BATAL),
      ).toHaveLength(0);
    });

    it('requires valid reason (min 5 trimmed chars, string only, no extra fields) and valid UUID param, rejecting invalid input with 400 VALIDATION_ERROR', async () => {
      const created = await createSale([{ productId: PROD_OLI_ID, quantity: 1 }]); // 10 -> 9

      const invalidBodies: Record<string, unknown>[] = [
        {},
        { reason: '' },
        { reason: '     ' }, // whitespace-only >= 5 chars
        { reason: 'abcd' }, // < 5 chars
        { reason: '  abc  ' }, // < 5 chars after trim
        { reason: 12345 }, // coerced number
        { reason: true }, // coerced boolean
        { reason: null },
        { reason: ['salah barang'] },
        { reason: { text: 'salah barang' } },
        // Forbidden extra fields
        { reason: 'Alasan cukup panjang', status: TransactionStatus.DIBATALKAN },
        { reason: 'Alasan cukup panjang', cancelledBy: KASIR_ID },
        { reason: 'Alasan cukup panjang', cancelledAt: '2026-12-05T00:00:00.000Z' },
      ];

      for (const body of invalidBodies) {
        const res = await request(app.getHttpServer())
          .post(`/api/transactions/${created.id}/cancel`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send(body)
          .expect(400);
        expect(res.body.code).toBe(ErrorCode.VALIDATION_ERROR);
      }

      // Invalid UUID param
      const badUuid = await request(app.getHttpServer())
        .post('/api/transactions/not-a-uuid/cancel')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ reason: 'Alasan valid pembatalan' })
        .expect(400);
      expect(badUuid.body.code).toBe(ErrorCode.VALIDATION_ERROR);

      // Transaction and stock untouched
      expect(transactionsStore.get(created.id)?.status).toBe(
        TransactionStatus.SELESAI,
      );
      expect(productsStore.get(PROD_OLI_ID)?.stockQuantity).toBe(9);
      expect(
        movementsStore.filter((m) => m.movementType === MovementType.BATAL),
      ).toHaveLength(0);
    });

    it('returns 404 NOT_FOUND when cancelling a non-existent transaction UUID', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/transactions/${UNKNOWN_TRANSACTION_ID}/cancel`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ reason: 'Transaksi tidak ditemukan' })
        .expect(404);

      expect(res.body).toEqual({
        message: 'Transaksi tidak ditemukan',
        code: ErrorCode.NOT_FOUND,
      });
    });

    it('rolls back status update and first product stock restoration atomically if restoring a later item fails', async () => {
      const created = await createSale([
        { productId: PROD_OLI_ID, quantity: 2 }, // 10 -> 8
        { productId: PROD_BUSI_ID, quantity: 2 }, // 5 -> 3
      ]);

      // PROD_OLI_ID ('5555...') is restored before PROD_BUSI_ID ('6666...'); fail on the second item
      failProductUpdateForId = PROD_BUSI_ID;

      const res = await request(app.getHttpServer())
        .post(`/api/transactions/${created.id}/cancel`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ reason: 'Gagal di tengah proses cancel' })
        .expect(500);

      expect(res.body.code).toBe(ErrorCode.INTERNAL_ERROR);

      // Entire DB transaction rolled back: status stays SELESAI, no partial stock restore, no BATAL movement
      const txAfter = transactionsStore.get(created.id)!;
      expect(txAfter.status).toBe(TransactionStatus.SELESAI);
      expect(txAfter.cancelReason).toBeNull();
      expect(txAfter.cancelledBy).toBeNull();
      expect(txAfter.cancelledAt).toBeNull();
      expect(productsStore.get(PROD_OLI_ID)?.stockQuantity).toBe(8);
      expect(productsStore.get(PROD_BUSI_ID)?.stockQuantity).toBe(3);
      expect(
        movementsStore.filter((m) => m.movementType === MovementType.BATAL),
      ).toHaveLength(0);
    });
  });
});

