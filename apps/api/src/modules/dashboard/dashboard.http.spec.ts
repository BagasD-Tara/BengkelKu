import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import {
  MovementType,
  PaymentMethod,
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
import { StockModule } from '../stock/stock.module';
import { TransactionsModule } from '../transactions/transactions.module';
import { DashboardModule } from './dashboard.module';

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
  purchasePrice: number;
  sellingPrice: number;
  stockQuantity: number;
  minimumStock: number;
  unit: string;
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
  unitCost: number | null;
  referenceId: string | null;
  notes: string | null;
  createdAt: Date;
}

const MINIMUM_STOCK_FIELD_REF = Symbol('product.fields.minimumStock');

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const KASIR_ID = '22222222-2222-4222-8222-222222222222';
const INACTIVE_OWNER_ID = '11111111-1111-4111-8111-111111111199';
const INACTIVE_KASIR_ID = '22222222-2222-4222-8222-222222222299';

const PROD_OLI_ID = '55555555-5555-4555-8555-555555555501';
const PROD_BUSI_ID = '55555555-5555-4555-8555-555555555502';
const PROD_BAN_ID = '55555555-5555-4555-8555-555555555503';
const PROD_REM_ID = '55555555-5555-4555-8555-555555555504';
const PROD_FILTER_ID = '55555555-5555-4555-8555-555555555505';
const PROD_LAMPU_ID = '55555555-5555-4555-8555-555555555506';
const PROD_RANTAI_ID = '55555555-5555-4555-8555-555555555507';
const PROD_INACTIVE_ID = '55555555-5555-4555-8555-555555555599';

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

function matchesProductWhere(
  record: MockProductRecord,
  where?: Record<string, unknown>,
): boolean {
  if (!where) return true;
  if (where.id !== undefined) {
    if (typeof where.id === 'string' && record.id !== where.id) return false;
    if (typeof where.id === 'object' && where.id !== null) {
      const idFilter = where.id as { in?: string[] };
      if (idFilter.in && !idFilter.in.includes(record.id)) return false;
    }
  }
  if (where.isActive !== undefined && record.isActive !== where.isActive) {
    return false;
  }
  if (
    where.stockQuantity !== undefined &&
    !matchesStockFilter(record, where.stockQuantity)
  ) {
    return false;
  }
  if (Array.isArray(where.AND)) {
    for (const sub of where.AND as Record<string, unknown>[]) {
      if (!matchesProductWhere(record, sub)) return false;
    }
  }
  return true;
}

function matchesTransactionWhere(
  record: MockTransactionRecord,
  where?: Record<string, unknown>,
): boolean {
  if (!where) return true;
  if (where.status !== undefined && record.status !== where.status) {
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

function matchesMovementWhere(
  record: MockStockMovementRecord,
  where?: Record<string, unknown>,
): boolean {
  if (!where) return true;
  if (
    where.movementType !== undefined &&
    record.movementType !== where.movementType
  ) {
    return false;
  }
  return true;
}

describe('Dashboard HTTP flow (GET /api/dashboard)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let usersById: Record<string, MockUserRecord>;
  let productsStore: Map<string, MockProductRecord>;
  let transactionsStore: Map<string, MockTransactionRecord>;
  let movementsStore: MockStockMovementRecord[];
  let sequenceCounter: number;

  let ownerToken: string;
  let kasirToken: string;
  let inactiveOwnerToken: string;
  let inactiveKasirToken: string;

  // Fixed reference "now": 2026-12-05 11:00:00 WIB (= 2026-12-05T04:00:00.000Z)
  // Today WIB range: 2026-12-04T17:00:00.000Z .. 2026-12-05T16:59:59.999Z
  // 7-day WIB range: 2026-11-28T17:00:00.000Z .. 2026-12-05T16:59:59.999Z
  const FIXED_NOW = new Date('2026-12-05T04:00:00.000Z');

  const projectObject = <T extends object>(
    obj: T,
    select?: Record<string, unknown>,
  ): Record<string, unknown> => {
    if (!select) return { ...(obj as Record<string, unknown>) };
    const out: Record<string, unknown> = {};
    for (const [key, spec] of Object.entries(select)) {
      if (spec === true) {
        out[key] = (obj as Record<string, unknown>)[key];
      } else if (spec && typeof spec === 'object' && 'select' in spec) {
        const nested = (obj as Record<string, unknown>)[key];
        out[key] =
          nested && typeof nested === 'object'
            ? projectObject(
                nested,
                (spec as { select: Record<string, unknown> }).select,
              )
            : nested;
      }
    }
    return out;
  };

  const hydrateTransaction = (
    record: MockTransactionRecord,
    include?: Record<string, unknown>,
  ) => {
    const user = usersById[record.userId];
    const base: Record<string, unknown> = { ...record };
    if (include?.user) {
      base.user = user ? { id: user.id, name: user.name } : null;
    }
    if (include?.items) {
      base.items = record.items.map((item) => ({ ...item }));
    }
    return base;
  };

  const hydrateMovement = (
    record: MockStockMovementRecord,
    args?: { select?: Record<string, unknown>; include?: Record<string, unknown> },
  ) => {
    const product = productsStore.get(record.productId);
    const user = usersById[record.userId];
    const full = {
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
    if (args?.select) {
      return projectObject(full, args.select);
    }
    return full;
  };

  const buildPrismaClient = () => {
    const client = {
      user: {
        findUnique: jest.fn(
          async (args: {
            where: { id?: string };
            select?: Record<string, unknown>;
          }) => {
            const found = args.where.id ? usersById[args.where.id] : undefined;
            if (!found) return null;
            return projectObject(found, args.select);
          },
        ),
      },
      product: {
        fields: {
          minimumStock: MINIMUM_STOCK_FIELD_REF,
        },
        count: jest.fn(async (args?: { where?: Record<string, unknown> }) => {
          return Array.from(productsStore.values()).filter((p) =>
            matchesProductWhere(p, args?.where),
          ).length;
        }),
        findUnique: jest.fn(
          async (args: {
            where: { id: string };
            select?: Record<string, unknown>;
          }) => {
            const found = productsStore.get(args.where.id);
            if (!found) return null;
            return projectObject(found, args.select);
          },
        ),
        findUniqueOrThrow: jest.fn(
          async (args: {
            where: { id: string };
            select?: Record<string, unknown>;
          }) => {
            const found = productsStore.get(args.where.id);
            if (!found) throw new Error('Product not found');
            return projectObject(found, args.select);
          },
        ),
        findMany: jest.fn(
          async (args?: {
            where?: Record<string, unknown>;
            select?: Record<string, unknown>;
            orderBy?: Array<Record<string, 'asc' | 'desc'>> | Record<string, 'asc' | 'desc'>;
            take?: number;
          }) => {
            let list = Array.from(productsStore.values()).filter((p) =>
              matchesProductWhere(p, args?.where),
            );
            if (args?.orderBy) {
              const orders = Array.isArray(args.orderBy)
                ? args.orderBy
                : [args.orderBy];
              list = list.sort((a, b) => {
                for (const order of orders) {
                  for (const [field, dir] of Object.entries(order)) {
                    const av = a[field as keyof MockProductRecord];
                    const bv = b[field as keyof MockProductRecord];
                    let cmp = 0;
                    if (typeof av === 'number' && typeof bv === 'number') {
                      cmp = av - bv;
                    } else if (typeof av === 'string' && typeof bv === 'string') {
                      cmp = av.localeCompare(bv);
                    }
                    if (cmp !== 0) return dir === 'desc' ? -cmp : cmp;
                  }
                }
                return 0;
              });
            }
            if (args?.take !== undefined) {
              list = list.slice(0, args.take);
            }
            return list.map((p) => projectObject(p, args?.select));
          },
        ),
        update: jest.fn(
          async (args: {
            where: { id: string };
            data: { stockQuantity?: { increment?: number; decrement?: number } };
            select?: Record<string, unknown>;
          }) => {
            const record = productsStore.get(args.where.id);
            if (!record) throw new Error('Product not found');
            if (args.data.stockQuantity?.increment !== undefined) {
              record.stockQuantity += args.data.stockQuantity.increment;
            }
            if (args.data.stockQuantity?.decrement !== undefined) {
              record.stockQuantity -= args.data.stockQuantity.decrement;
            }
            return projectObject(record, args.select);
          },
        ),
        updateMany: jest.fn(
          async (args: {
            where: Record<string, unknown>;
            data: { stockQuantity?: { decrement?: number; increment?: number } };
          }) => {
            const matched = Array.from(productsStore.values()).filter((p) =>
              matchesProductWhere(p, args.where),
            );
            for (const record of matched) {
              if (args.data.stockQuantity?.decrement !== undefined) {
                record.stockQuantity -= args.data.stockQuantity.decrement;
              }
              if (args.data.stockQuantity?.increment !== undefined) {
                record.stockQuantity += args.data.stockQuantity.increment;
              }
            }
            return { count: matched.length };
          },
        ),
      },
      transaction: {
        aggregate: jest.fn(
          async (args?: { where?: Record<string, unknown> }) => {
            const matched = Array.from(transactionsStore.values()).filter((t) =>
              matchesTransactionWhere(t, args?.where),
            );
            const sum = matched.reduce((acc, t) => acc + t.totalAmount, 0);
            return {
              _sum: { totalAmount: matched.length > 0 ? sum : null },
              _count: { _all: matched.length },
            };
          },
        ),
        findUnique: jest.fn(
          async (args: {
            where: { id?: string; idempotencyKey?: string };
            include?: Record<string, unknown>;
            select?: Record<string, unknown>;
          }) => {
            let found: MockTransactionRecord | undefined;
            if (args.where.id) {
              found = transactionsStore.get(args.where.id);
            } else if (args.where.idempotencyKey) {
              found = Array.from(transactionsStore.values()).find(
                (t) => t.idempotencyKey === args.where.idempotencyKey,
              );
            }
            if (!found) return null;
            if (args.select) return projectObject(found, args.select);
            return hydrateTransaction(found, args.include);
          },
        ),
        findUniqueOrThrow: jest.fn(
          async (args: {
            where: { id: string };
            include?: Record<string, unknown>;
          }) => {
            const found = transactionsStore.get(args.where.id);
            if (!found) throw new Error('Transaction not found');
            return hydrateTransaction(found, args.include);
          },
        ),
        findMany: jest.fn(
          async (args?: {
            where?: Record<string, unknown>;
            orderBy?: { transactionDate?: 'asc' | 'desc' };
            take?: number;
            select?: Record<string, unknown>;
            include?: Record<string, unknown>;
          }) => {
            let list = Array.from(transactionsStore.values()).filter((t) =>
              matchesTransactionWhere(t, args?.where),
            );
            if (args?.orderBy?.transactionDate) {
              const dir = args.orderBy.transactionDate;
              list = list.sort((a, b) =>
                dir === 'desc'
                  ? b.transactionDate.getTime() - a.transactionDate.getTime()
                  : a.transactionDate.getTime() - b.transactionDate.getTime(),
              );
            }
            if (args?.take !== undefined) {
              list = list.slice(0, args.take);
            }
            return list.map((t) =>
              args?.select
                ? projectObject(t, args.select)
                : hydrateTransaction(t, args?.include),
            );
          },
        ),
        create: jest.fn(
          async (args: {
            data: {
              transactionNumber: string;
              idempotencyKey: string;
              userId: string;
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
            include?: Record<string, unknown>;
          }) => {
            const id = randomUUID();
            const record: MockTransactionRecord = {
              id,
              transactionNumber: args.data.transactionNumber,
              idempotencyKey: args.data.idempotencyKey,
              userId: args.data.userId,
              transactionDate: new Date(),
              subtotal: args.data.subtotal,
              discount: args.data.discount,
              totalAmount: args.data.totalAmount,
              paymentMethod: args.data.paymentMethod,
              status: args.data.status,
              cancelReason: null,
              cancelledBy: null,
              cancelledAt: null,
              items: args.data.items.create.map((item) => ({
                id: randomUUID(),
                transactionId: id,
                ...item,
              })),
            };
            transactionsStore.set(id, record);
            return hydrateTransaction(record, args.include);
          },
        ),
        updateMany: jest.fn(
          async (args: {
            where: { id?: string; status?: TransactionStatus };
            data: {
              status?: TransactionStatus;
              cancelReason?: string;
              cancelledBy?: string;
              cancelledAt?: Date;
            };
          }) => {
            const record = args.where.id
              ? transactionsStore.get(args.where.id)
              : undefined;
            if (!record) return { count: 0 };
            if (
              args.where.status !== undefined &&
              record.status !== args.where.status
            ) {
              return { count: 0 };
            }
            if (args.data.status !== undefined) record.status = args.data.status;
            if (args.data.cancelReason !== undefined) {
              record.cancelReason = args.data.cancelReason;
            }
            if (args.data.cancelledBy !== undefined) {
              record.cancelledBy = args.data.cancelledBy;
            }
            if (args.data.cancelledAt !== undefined) {
              record.cancelledAt = args.data.cancelledAt;
            }
            return { count: 1 };
          },
        ),
      },
      stockMovement: {
        findMany: jest.fn(
          async (args?: {
            where?: Record<string, unknown>;
            orderBy?: { createdAt?: 'asc' | 'desc' };
            take?: number;
            select?: Record<string, unknown>;
            include?: Record<string, unknown>;
          }) => {
            let list = movementsStore.filter((m) =>
              matchesMovementWhere(m, args?.where),
            );
            if (args?.orderBy?.createdAt) {
              const dir = args.orderBy.createdAt;
              list = list.sort((a, b) =>
                dir === 'desc'
                  ? b.createdAt.getTime() - a.createdAt.getTime()
                  : a.createdAt.getTime() - b.createdAt.getTime(),
              );
            }
            if (args?.take !== undefined) {
              list = list.slice(0, args.take);
            }
            return list.map((m) => hydrateMovement(m, args));
          },
        ),
        create: jest.fn(
          async (args: {
            data: {
              productId: string;
              userId: string;
              movementType: MovementType;
              quantityChange: number;
              stockAfter: number;
              unitCost?: number | null;
              referenceId?: string | null;
              notes?: string | null;
            };
            include?: Record<string, unknown>;
          }) => {
            const record: MockStockMovementRecord = {
              id: randomUUID(),
              productId: args.data.productId,
              userId: args.data.userId,
              movementType: args.data.movementType,
              quantityChange: args.data.quantityChange,
              stockAfter: args.data.stockAfter,
              unitCost: args.data.unitCost ?? null,
              referenceId: args.data.referenceId ?? null,
              notes: args.data.notes ?? null,
              createdAt: new Date(),
            };
            movementsStore.push(record);
            return hydrateMovement(record, { include: args.include });
          },
        ),
        createMany: jest.fn(
          async (args: {
            data: Array<{
              productId: string;
              userId: string;
              movementType: MovementType;
              quantityChange: number;
              stockAfter: number;
              unitCost?: number | null;
              referenceId?: string | null;
              notes?: string | null;
            }>;
          }) => {
            for (const row of args.data) {
              movementsStore.push({
                id: randomUUID(),
                productId: row.productId,
                userId: row.userId,
                movementType: row.movementType,
                quantityChange: row.quantityChange,
                stockAfter: row.stockAfter,
                unitCost: row.unitCost ?? null,
                referenceId: row.referenceId ?? null,
                notes: row.notes ?? null,
                createdAt: new Date(),
              });
            }
            return { count: args.data.length };
          },
        ),
      },
      $queryRaw: jest.fn(
        async (strings: TemplateStringsArray, ...values: unknown[]) => {
          const sql = strings.join(' ');
          if (sql.includes('transaction_number_seq')) {
            sequenceCounter += 1;
            return [{ seq: BigInt(sequenceCounter) }];
          }

          // Combined dashboard CTE query
          const [
            todayStart,
            todayEnd,
            lowStockLimitRaw,
            sevenDaysStart,
            sevenDaysEnd,
            topProductsLimitRaw,
            recentTxLimitRaw,
            recentStockLimitRaw,
          ] = values as [Date, Date, number, Date, Date, number, number, number];

          const allTransactions = Array.from(transactionsStore.values());
          const todayCompleted = allTransactions.filter(
            (t) =>
              t.status === TransactionStatus.SELESAI &&
              t.transactionDate.getTime() >= todayStart.getTime() &&
              t.transactionDate.getTime() <= todayEnd.getTime(),
          );
          const todayRevenue = todayCompleted.reduce(
            (acc, t) => acc + t.totalAmount,
            0,
          );

          const activeProducts = Array.from(productsStore.values()).filter(
            (p) => p.isActive,
          );
          const lowStockCount = activeProducts.filter(
            (p) => p.stockQuantity > 0 && p.stockQuantity <= p.minimumStock,
          ).length;
          const outOfStockCount = activeProducts.filter(
            (p) => p.stockQuantity === 0,
          ).length;
          const lowStockItems = activeProducts
            .filter((p) => p.stockQuantity <= p.minimumStock)
            .sort(
              (a, b) =>
                a.stockQuantity - b.stockQuantity ||
                a.name.localeCompare(b.name),
            )
            .slice(0, Number(lowStockLimitRaw ?? 10))
            .map((p) => ({
              id: p.id,
              code: p.code,
              name: p.name,
              stockQuantity: p.stockQuantity,
              minimumStock: p.minimumStock,
            }));

          const grouped = new Map<
            string,
            {
              productId: string;
              name: string;
              totalQuantity: number;
              totalRevenue: number;
            }
          >();

          for (const trx of allTransactions) {
            if (trx.status !== TransactionStatus.SELESAI) continue;
            if (
              trx.transactionDate.getTime() < sevenDaysStart.getTime() ||
              trx.transactionDate.getTime() > sevenDaysEnd.getTime()
            ) {
              continue;
            }
            for (const item of trx.items) {
              const product = productsStore.get(item.productId);
              if (!product) continue;
              const prev = grouped.get(item.productId) ?? {
                productId: item.productId,
                name: product.name,
                totalQuantity: 0,
                totalRevenue: 0,
              };
              prev.totalQuantity += item.quantity;
              prev.totalRevenue += item.subtotal;
              grouped.set(item.productId, prev);
            }
          }

          const topProducts = Array.from(grouped.values())
            .sort(
              (a, b) =>
                b.totalQuantity - a.totalQuantity ||
                b.totalRevenue - a.totalRevenue ||
                a.name.localeCompare(b.name),
            )
            .slice(0, Number(topProductsLimitRaw ?? 5))
            .map((row) => ({
              productId: row.productId,
              name: row.name,
              totalQuantity: row.totalQuantity,
            }));

          const recentTransactions = [...allTransactions]
            .sort(
              (a, b) =>
                b.transactionDate.getTime() - a.transactionDate.getTime(),
            )
            .slice(0, Number(recentTxLimitRaw ?? 10))
            .map((t) => ({
              transactionNumber: t.transactionNumber,
              totalAmount: t.totalAmount,
              status: t.status,
              at: t.transactionDate.toISOString(),
            }));

          const recentStockIns = movementsStore
            .filter((m) => m.movementType === MovementType.MASUK)
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
            .slice(0, Number(recentStockLimitRaw ?? 10))
            .map((m) => ({
              quantityChange: m.quantityChange,
              at: m.createdAt.toISOString(),
              productName: productsStore.get(m.productId)?.name ?? '',
            }));

          return [
            {
              todayRevenue: BigInt(todayRevenue),
              todayTransactionCount: BigInt(todayCompleted.length),
              activeProductCount: BigInt(activeProducts.length),
              lowStockCount: BigInt(lowStockCount),
              outOfStockCount: BigInt(outOfStockCount),
              lowStockItems,
              topProducts,
              recentTransactions,
              recentStockIns,
            },
          ];
        },
      ),
      $transaction: jest.fn(
        async <T>(cb: (tx: unknown) => Promise<T>): Promise<T> => {
          return cb(client);
        },
      ),
    };

    return client;
  };

  const seedDefaultData = () => {
    productsStore.clear();
    transactionsStore.clear();
    movementsStore.length = 0;
    sequenceCounter = 100;

    const products: MockProductRecord[] = [
      // HABIS (stockQuantity = 0, minimumStock = 5)
      {
        id: PROD_BUSI_ID,
        code: 'BUS-001',
        name: 'Busi NGK Iridium',
        purchasePrice: 20000,
        sellingPrice: 35000,
        stockQuantity: 0,
        minimumStock: 5,
        unit: 'pcs',
        isActive: true,
      },
      // HABIS with minimumStock = 0 (must still be HABIS & included in lowStockItems)
      {
        id: PROD_LAMPU_ID,
        code: 'LMP-001',
        name: 'Bohlam Depan LED',
        purchasePrice: 25000,
        sellingPrice: 40000,
        stockQuantity: 0,
        minimumStock: 0,
        unit: 'pcs',
        isActive: true,
      },
      // MENIPIS (0 < stockQuantity <= minimumStock)
      {
        id: PROD_OLI_ID,
        code: 'OLI-001',
        name: 'Oli Mesin Yamalube 1L',
        purchasePrice: 35000,
        sellingPrice: 45000,
        stockQuantity: 3,
        minimumStock: 5,
        unit: 'botol',
        isActive: true,
      },
      // MENIPIS at exact minimum boundary (stockQuantity === minimumStock)
      {
        id: PROD_REM_ID,
        code: 'REM-001',
        name: 'Kampas Rem Depan',
        purchasePrice: 25000,
        sellingPrice: 40000,
        stockQuantity: 5,
        minimumStock: 5,
        unit: 'set',
        isActive: true,
      },
      // TERSEDIA
      {
        id: PROD_BAN_ID,
        code: 'BAN-001',
        name: 'Ban Luar IRC 80/90',
        purchasePrice: 150000,
        sellingPrice: 200000,
        stockQuantity: 12,
        minimumStock: 4,
        unit: 'pcs',
        isActive: true,
      },
      {
        id: PROD_FILTER_ID,
        code: 'FLT-001',
        name: 'Filter Udara Beat',
        purchasePrice: 30000,
        sellingPrice: 50000,
        stockQuantity: 15,
        minimumStock: 3,
        unit: 'pcs',
        isActive: true,
      },
      {
        id: PROD_RANTAI_ID,
        code: 'RNT-001',
        name: 'Rantai Motor 428H',
        purchasePrice: 70000,
        sellingPrice: 95000,
        stockQuantity: 8,
        minimumStock: 2,
        unit: 'set',
        isActive: true,
      },
      // NONAKTIF with stock 0 (must be excluded from all product/stock counts & lowStockItems)
      {
        id: PROD_INACTIVE_ID,
        code: 'OLD-001',
        name: 'Aki Lama Nonaktif',
        purchasePrice: 100000,
        sellingPrice: 150000,
        stockQuantity: 0,
        minimumStock: 5,
        unit: 'pcs',
        isActive: false,
      },
    ];

    for (const p of products) {
      productsStore.set(p.id, p);
    }

    const addTransaction = (trx: Omit<MockTransactionRecord, 'id' | 'idempotencyKey'>) => {
      const id = randomUUID();
      transactionsStore.set(id, {
        ...trx,
        id,
        idempotencyKey: randomUUID(),
        items: trx.items.map((item) => ({ ...item, transactionId: id })),
      });
    };

    // 1. Today WIB exact start boundary: 2026-12-05 00:00:00.000 WIB (= 2026-12-04T17:00:00.000Z), SELESAI
    addTransaction({
      transactionNumber: 'TRX-20261205-000001',
      userId: KASIR_ID,
      transactionDate: new Date('2026-12-04T17:00:00.000Z'),
      subtotal: 90000,
      discount: 10000,
      totalAmount: 80000, // net after discount
      paymentMethod: PaymentMethod.TUNAI,
      status: TransactionStatus.SELESAI,
      cancelReason: null,
      cancelledBy: null,
      cancelledAt: null,
      items: [
        {
          id: randomUUID(),
          transactionId: '',
          productId: PROD_OLI_ID,
          itemName: 'Oli Mesin Yamalube 1L',
          quantity: 2,
          unitPrice: 45000,
          subtotal: 90000,
        },
      ],
    });

    // 2. Today WIB morning: 2026-12-05 10:30:00 WIB (= 2026-12-05T03:30:00.000Z), SELESAI
    addTransaction({
      transactionNumber: 'TRX-20261205-000002',
      userId: OWNER_ID,
      transactionDate: new Date('2026-12-05T03:30:00.000Z'),
      subtotal: 240000,
      discount: 0,
      totalAmount: 240000,
      paymentMethod: PaymentMethod.QRIS,
      status: TransactionStatus.SELESAI,
      cancelReason: null,
      cancelledBy: null,
      cancelledAt: null,
      items: [
        {
          id: randomUUID(),
          transactionId: '',
          productId: PROD_BAN_ID,
          itemName: 'Ban Luar IRC 80/90',
          quantity: 1,
          unitPrice: 200000,
          subtotal: 200000,
        },
        {
          id: randomUUID(),
          transactionId: '',
          productId: PROD_REM_ID,
          itemName: 'Kampas Rem Depan',
          quantity: 1,
          unitPrice: 40000,
          subtotal: 40000,
        },
      ],
    });

    // 3. Today WIB DIBATALKAN: must NOT count toward todayRevenue, todayTransactionCount, or topProducts!
    addTransaction({
      transactionNumber: 'TRX-20261205-000003',
      userId: KASIR_ID,
      transactionDate: new Date('2026-12-05T03:45:00.000Z'),
      subtotal: 500000,
      discount: 0,
      totalAmount: 500000,
      paymentMethod: PaymentMethod.TRANSFER,
      status: TransactionStatus.DIBATALKAN,
      cancelReason: 'Pelanggan batal beli',
      cancelledBy: OWNER_ID,
      cancelledAt: new Date('2026-12-05T03:50:00.000Z'),
      items: [
        {
          id: randomUUID(),
          transactionId: '',
          productId: PROD_FILTER_ID,
          itemName: 'Filter Udara Beat',
          quantity: 10,
          unitPrice: 50000,
          subtotal: 500000,
        },
      ],
    });

    // 4. Yesterday WIB exact end boundary: 2026-12-04 23:59:59.999 WIB (= 2026-12-04T16:59:59.999Z)
    // Excluded from todayRevenue & todayTransactionCount, INCLUDED in 7-day topProducts!
    addTransaction({
      transactionNumber: 'TRX-20261204-000010',
      userId: KASIR_ID,
      transactionDate: new Date('2026-12-04T16:59:59.999Z'),
      subtotal: 315000,
      discount: 0,
      totalAmount: 315000,
      paymentMethod: PaymentMethod.TUNAI,
      status: TransactionStatus.SELESAI,
      cancelReason: null,
      cancelledBy: null,
      cancelledAt: null,
      items: [
        {
          id: randomUUID(),
          transactionId: '',
          productId: PROD_OLI_ID,
          itemName: 'Oli Mesin Yamalube 1L',
          quantity: 7,
          unitPrice: 45000,
          subtotal: 315000,
        },
      ],
    });

    // 5. Within 7-day WIB window (3 days ago): adds 4 other products to test top-5 ranking & cap
    addTransaction({
      transactionNumber: 'TRX-20261202-000005',
      userId: OWNER_ID,
      transactionDate: new Date('2026-12-02T05:00:00.000Z'),
      subtotal: 890000,
      discount: 0,
      totalAmount: 890000,
      paymentMethod: PaymentMethod.TUNAI,
      status: TransactionStatus.SELESAI,
      cancelReason: null,
      cancelledBy: null,
      cancelledAt: null,
      items: [
        {
          id: randomUUID(),
          transactionId: '',
          productId: PROD_BUSI_ID,
          itemName: 'Busi NGK Iridium',
          quantity: 6,
          unitPrice: 35000,
          subtotal: 210000,
        },
        {
          id: randomUUID(),
          transactionId: '',
          productId: PROD_FILTER_ID,
          itemName: 'Filter Udara Beat',
          quantity: 5,
          unitPrice: 50000,
          subtotal: 250000,
        },
        {
          id: randomUUID(),
          transactionId: '',
          productId: PROD_RANTAI_ID,
          itemName: 'Rantai Motor 428H',
          quantity: 4,
          unitPrice: 95000,
          subtotal: 380000,
        },
        {
          id: randomUUID(),
          transactionId: '',
          productId: PROD_REM_ID,
          itemName: 'Kampas Rem Depan',
          quantity: 2, // +1 from today = 3 total
          unitPrice: 40000,
          subtotal: 80000,
        },
      ],
    });

    // 6. Older than 7 WIB days (2026-11-28 23:59:59.999 WIB = 2026-11-28T16:59:59.999Z)
    // Must be EXCLUDED from 7-day topProducts!
    addTransaction({
      transactionNumber: 'TRX-20261128-000001',
      userId: OWNER_ID,
      transactionDate: new Date('2026-11-28T16:59:59.999Z'),
      subtotal: 4000000,
      discount: 0,
      totalAmount: 4000000,
      paymentMethod: PaymentMethod.TRANSFER,
      status: TransactionStatus.SELESAI,
      cancelReason: null,
      cancelledBy: null,
      cancelledAt: null,
      items: [
        {
          id: randomUUID(),
          transactionId: '',
          productId: PROD_BAN_ID,
          itemName: 'Ban Luar IRC 80/90',
          quantity: 20,
          unitPrice: 200000,
          subtotal: 4000000,
        },
      ],
    });

    // Stock movements: MASUK (shown in recentActivities) and JUAL/BATAL/PENYESUAIAN (ignored in recentActivities)
    movementsStore.push(
      {
        id: randomUUID(),
        productId: PROD_OLI_ID,
        userId: KASIR_ID,
        movementType: MovementType.MASUK,
        quantityChange: 10,
        stockAfter: 13,
        unitCost: 35000,
        referenceId: null,
        notes: 'Restock pagi',
        createdAt: new Date('2026-12-05T03:40:00.000Z'),
      },
      {
        id: randomUUID(),
        productId: PROD_OLI_ID,
        userId: KASIR_ID,
        movementType: MovementType.JUAL,
        quantityChange: -2,
        stockAfter: 11,
        unitCost: null,
        referenceId: 'ref-sale',
        notes: null,
        createdAt: new Date('2026-12-05T03:55:00.000Z'),
      },
      {
        id: randomUUID(),
        productId: PROD_FILTER_ID,
        userId: OWNER_ID,
        movementType: MovementType.BATAL,
        quantityChange: 10,
        stockAfter: 15,
        unitCost: null,
        referenceId: 'ref-cancel',
        notes: 'Pelanggan batal beli',
        createdAt: new Date('2026-12-05T03:50:00.000Z'),
      },
      {
        id: randomUUID(),
        productId: PROD_BAN_ID,
        userId: OWNER_ID,
        movementType: MovementType.PENYESUAIAN,
        quantityChange: -1,
        stockAfter: 12,
        unitCost: null,
        referenceId: null,
        notes: 'Stock opname',
        createdAt: new Date('2026-12-05T03:58:00.000Z'),
      },
    );
  };

  beforeAll(async () => {
    productsStore = new Map();
    transactionsStore = new Map();
    movementsStore = [];

    usersById = {
      [OWNER_ID]: {
        id: OWNER_ID,
        name: 'Owner Bengkel',
        email: 'owner@bengkelku.id',
        role: Role.OWNER,
        isActive: true,
        createdAt: new Date('2026-11-01T00:00:00.000Z'),
      },
      [KASIR_ID]: {
        id: KASIR_ID,
        name: 'Budi Kasir',
        email: 'kasir@bengkelku.id',
        role: Role.KASIR,
        isActive: true,
        createdAt: new Date('2026-11-02T00:00:00.000Z'),
      },
      [INACTIVE_OWNER_ID]: {
        id: INACTIVE_OWNER_ID,
        name: 'Owner Nonaktif',
        email: 'inactive-owner@bengkelku.id',
        role: Role.OWNER,
        isActive: false,
        createdAt: new Date('2026-11-01T00:00:00.000Z'),
      },
      [INACTIVE_KASIR_ID]: {
        id: INACTIVE_KASIR_ID,
        name: 'Kasir Nonaktif',
        email: 'inactive-kasir@bengkelku.id',
        role: Role.KASIR,
        isActive: false,
        createdAt: new Date('2026-11-02T00:00:00.000Z'),
      },
    };

    const prismaMock = buildPrismaClient();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              JWT_SECRET: 'test-dashboard-secret',
              JWT_EXPIRES_IN: '7d',
            }),
          ],
        }),
        PrismaModule,
        AuthModule,
        StockModule,
        TransactionsModule,
        DashboardModule,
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
    ownerToken = jwtService.sign({ sub: OWNER_ID, role: Role.OWNER });
    kasirToken = jwtService.sign({ sub: KASIR_ID, role: Role.KASIR });
    inactiveOwnerToken = jwtService.sign({
      sub: INACTIVE_OWNER_ID,
      role: Role.OWNER,
    });
    inactiveKasirToken = jwtService.sign({
      sub: INACTIVE_KASIR_ID,
      role: Role.KASIR,
    });
  });

  beforeEach(() => {
    jest.useFakeTimers({
      now: FIXED_NOW,
      doNotFake: [
        'nextTick',
        'setImmediate',
        'setTimeout',
        'clearTimeout',
        'setInterval',
        'clearInterval',
        'hrtime',
        'performance',
      ],
    });
    seedDefaultData();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns accurate dashboard summary (200) for both OWNER and KASIR without exposing purchasePrice', async () => {
    for (const token of [ownerToken, kasirToken]) {
      const res = await request(app.getHttpServer())
        .get('/api/dashboard')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body).toHaveProperty('data');
      const data = res.body.data;

      // Pendapatan hari ini (WIB): only SELESAI today (80.000 + 240.000 = 320.000); excludes DIBATALKAN & yesterday
      expect(data.todayRevenue).toBe(320000);
      expect(data.todayTransactionCount).toBe(2);

      // Jumlah jenis barang aktif: 7 active (excludes 1 inactive)
      expect(data.activeProductCount).toBe(7);

      // Stok menipis (0 < qty <= min): OLI (3<=5), REM (5<=5) => 2
      expect(data.lowStockCount).toBe(2);

      // Stok habis (qty === 0, active): BUSI (0), LAMPU (0, min 0) => 2 (excludes inactive)
      expect(data.outOfStockCount).toBe(2);

      // Daftar stok menipis/habis terurut stockQuantity ASC, name ASC
      expect(data.lowStockItems).toEqual([
        {
          id: PROD_LAMPU_ID,
          code: 'LMP-001',
          name: 'Bohlam Depan LED',
          stockQuantity: 0,
          minimumStock: 0,
          stockStatus: 'HABIS',
        },
        {
          id: PROD_BUSI_ID,
          code: 'BUS-001',
          name: 'Busi NGK Iridium',
          stockQuantity: 0,
          minimumStock: 5,
          stockStatus: 'HABIS',
        },
        {
          id: PROD_OLI_ID,
          code: 'OLI-001',
          name: 'Oli Mesin Yamalube 1L',
          stockQuantity: 3,
          minimumStock: 5,
          stockStatus: 'MENIPIS',
        },
        {
          id: PROD_REM_ID,
          code: 'REM-001',
          name: 'Kampas Rem Depan',
          stockQuantity: 5,
          minimumStock: 5,
          stockStatus: 'MENIPIS',
        },
      ]);

      // Tidak membocorkan purchasePrice
      for (const item of data.lowStockItems) {
        expect(item).not.toHaveProperty('purchasePrice');
      }

      // Barang terlaris 7 hari terakhir (top 5, hanya SELESAI, mengecualikan > 7 hari & DIBATALKAN):
      // OLI: 2 (today) + 7 (yesterday) = 9
      // BUSI: 6
      // FILTER: 5 (DIBATALKAN qty 10 tidak dihitung!)
      // RANTAI: 4
      // REM: 1 (today) + 2 (3d ago) = 3
      // BAN: 1 (today; qty 20 pada >7 hari tidak dihitung!) -> peringkat 6, tidak masuk top 5
      expect(data.topProducts).toEqual([
        {
          productId: PROD_OLI_ID,
          name: 'Oli Mesin Yamalube 1L',
          totalQuantity: 9,
        },
        {
          productId: PROD_BUSI_ID,
          name: 'Busi NGK Iridium',
          totalQuantity: 6,
        },
        {
          productId: PROD_FILTER_ID,
          name: 'Filter Udara Beat',
          totalQuantity: 5,
        },
        {
          productId: PROD_RANTAI_ID,
          name: 'Rantai Motor 428H',
          totalQuantity: 4,
        },
        {
          productId: PROD_REM_ID,
          name: 'Kampas Rem Depan',
          totalQuantity: 3,
        },
      ]);

      // Aktivitas terbaru: gabungan TRANSACTION & STOCK_IN (MASUK saja; JUAL/BATAL/PENYESUAIAN diabaikan), urut terbaru
      expect(data.recentActivities).toEqual([
        {
          type: 'TRANSACTION',
          label: `TRX-20261205-000003 - Rp${(500000).toLocaleString('id-ID')} (DIBATALKAN)`,
          at: '2026-12-05T03:45:00.000Z',
        },
        {
          type: 'STOCK_IN',
          label: 'Barang masuk Oli Mesin Yamalube 1L (+10)',
          at: '2026-12-05T03:40:00.000Z',
        },
        {
          type: 'TRANSACTION',
          label: `TRX-20261205-000002 - Rp${(240000).toLocaleString('id-ID')} (SELESAI)`,
          at: '2026-12-05T03:30:00.000Z',
        },
        {
          type: 'TRANSACTION',
          label: `TRX-20261205-000001 - Rp${(80000).toLocaleString('id-ID')} (SELESAI)`,
          at: '2026-12-04T17:00:00.000Z',
        },
        {
          type: 'TRANSACTION',
          label: `TRX-20261204-000010 - Rp${(315000).toLocaleString('id-ID')} (SELESAI)`,
          at: '2026-12-04T16:59:59.999Z',
        },
        {
          type: 'TRANSACTION',
          label: `TRX-20261202-000005 - Rp${(890000).toLocaleString('id-ID')} (SELESAI)`,
          at: '2026-12-02T05:00:00.000Z',
        },
        {
          type: 'TRANSACTION',
          label: `TRX-20261128-000001 - Rp${(4000000).toLocaleString('id-ID')} (SELESAI)`,
          at: '2026-11-28T16:59:59.999Z',
        },
      ]);
    }
  });

  it('caps lowStockItems and recentActivities at 10 entries even when more exist', async () => {
    // Seed 12 low/out-of-stock products
    productsStore.clear();
    transactionsStore.clear();
    movementsStore.length = 0;

    for (let i = 1; i <= 12; i++) {
      const id = randomUUID();
      productsStore.set(id, {
        id,
        code: `LOW-${String(i).padStart(2, '0')}`,
        name: `Barang Menipis ${String(i).padStart(2, '0')}`,
        purchasePrice: 10000,
        sellingPrice: 15000,
        stockQuantity: i <= 3 ? 0 : 2,
        minimumStock: 5,
        unit: 'pcs',
        isActive: true,
      });
    }

    const sampleProductId = Array.from(productsStore.keys())[0];
    // Seed 6 transactions + 6 stock-ins = 12 total activities
    for (let i = 0; i < 6; i++) {
      const trxId = randomUUID();
      transactionsStore.set(trxId, {
        id: trxId,
        transactionNumber: `TRX-20261205-00001${i}`,
        idempotencyKey: randomUUID(),
        userId: KASIR_ID,
        transactionDate: new Date(`2026-12-05T03:${String(10 + i * 2).padStart(2, '0')}:00.000Z`),
        subtotal: 15000,
        discount: 0,
        totalAmount: 15000,
        paymentMethod: PaymentMethod.TUNAI,
        status: TransactionStatus.SELESAI,
        cancelReason: null,
        cancelledBy: null,
        cancelledAt: null,
        items: [],
      });

      movementsStore.push({
        id: randomUUID(),
        productId: sampleProductId,
        userId: KASIR_ID,
        movementType: MovementType.MASUK,
        quantityChange: 5,
        stockAfter: 5,
        unitCost: 10000,
        referenceId: null,
        notes: null,
        createdAt: new Date(`2026-12-05T03:${String(11 + i * 2).padStart(2, '0')}:00.000Z`),
      });
    }

    const res = await request(app.getHttpServer())
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    const data = res.body.data;
    expect(data.activeProductCount).toBe(12);
    expect(data.outOfStockCount).toBe(3);
    expect(data.lowStockCount).toBe(9);
    expect(data.lowStockItems).toHaveLength(10);
    expect(data.lowStockItems.slice(0, 3).every((i: { stockStatus: string }) => i.stockStatus === 'HABIS')).toBe(true);
    expect(data.lowStockItems.slice(3).every((i: { stockStatus: string }) => i.stockStatus === 'MENIPIS')).toBe(true);
    expect(data.recentActivities).toHaveLength(10);
    // Verify strictly descending timestamp order
    for (let i = 1; i < data.recentActivities.length; i++) {
      expect(
        Date.parse(data.recentActivities[i - 1].at),
      ).toBeGreaterThanOrEqual(Date.parse(data.recentActivities[i].at));
    }
  });

  it('reflects live transactions, cancellations (excluding cancelled from revenue/topProducts), and stock-ins immediately', async () => {
    // 1. KASIR sells all 3 remaining OLI (making OLI HABIS!) with discount 5.000 -> totalAmount = 130.000
    jest.setSystemTime(new Date('2026-12-05T04:10:00.000Z'));
    const saleRes = await request(app.getHttpServer())
      .post('/api/transactions')
      .set('Authorization', `Bearer ${kasirToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        items: [{ productId: PROD_OLI_ID, quantity: 3 }],
        discount: 5000,
        paymentMethod: PaymentMethod.TUNAI,
      })
      .expect(201);

    const saleId: string = saleRes.body.data.id;
    const saleNumber: string = saleRes.body.data.transactionNumber;

    const afterSale = await request(app.getHttpServer())
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${kasirToken}`)
      .expect(200);

    expect(afterSale.body.data.todayRevenue).toBe(320000 + 130000);
    expect(afterSale.body.data.todayTransactionCount).toBe(3);
    expect(afterSale.body.data.lowStockCount).toBe(1); // only REM now
    expect(afterSale.body.data.outOfStockCount).toBe(3); // BUSI, LAMPU, and now OLI
    expect(afterSale.body.data.topProducts[0]).toEqual({
      productId: PROD_OLI_ID,
      name: 'Oli Mesin Yamalube 1L',
      totalQuantity: 12, // 9 + 3
    });
    expect(afterSale.body.data.recentActivities[0]).toEqual({
      type: 'TRANSACTION',
      label: `${saleNumber} - Rp${(130000).toLocaleString('id-ID')} (SELESAI)`,
      at: '2026-12-05T04:10:00.000Z',
    });

    // 2. OWNER cancels that sale -> revenue, transactionCount, topProducts, and stock revert accurately
    jest.setSystemTime(new Date('2026-12-05T04:15:00.000Z'));
    await request(app.getHttpServer())
      .post(`/api/transactions/${saleId}/cancel`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ reason: 'Salah input barang oleh kasir' })
      .expect(200);

    const afterCancel = await request(app.getHttpServer())
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    expect(afterCancel.body.data.todayRevenue).toBe(320000);
    expect(afterCancel.body.data.todayTransactionCount).toBe(2);
    expect(afterCancel.body.data.lowStockCount).toBe(2); // OLI back to 3 (MENIPIS)
    expect(afterCancel.body.data.outOfStockCount).toBe(2);
    expect(afterCancel.body.data.topProducts[0]).toEqual({
      productId: PROD_OLI_ID,
      name: 'Oli Mesin Yamalube 1L',
      totalQuantity: 9,
    });
    expect(afterCancel.body.data.recentActivities[0]).toEqual({
      type: 'TRANSACTION',
      label: `${saleNumber} - Rp${(130000).toLocaleString('id-ID')} (DIBATALKAN)`,
      at: '2026-12-05T04:10:00.000Z',
    });

    // 3. KASIR records stock-in (+10) for BUSI (was 0 HABIS -> now 10 TERSEDIA)
    jest.setSystemTime(new Date('2026-12-05T04:20:00.000Z'));
    await request(app.getHttpServer())
      .post('/api/stock-in')
      .set('Authorization', `Bearer ${kasirToken}`)
      .send({
        productId: PROD_BUSI_ID,
        quantity: 10,
        unitCost: 20000,
        notes: 'Restock busi',
      })
      .expect(201);

    const afterStockIn = await request(app.getHttpServer())
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${kasirToken}`)
      .expect(200);

    expect(afterStockIn.body.data.outOfStockCount).toBe(1); // only LAMPU left
    expect(afterStockIn.body.data.lowStockCount).toBe(2); // OLI & REM
    expect(
      afterStockIn.body.data.lowStockItems.find(
        (item: { id: string }) => item.id === PROD_BUSI_ID,
      ),
    ).toBeUndefined();
    expect(afterStockIn.body.data.recentActivities[0]).toEqual({
      type: 'STOCK_IN',
      label: 'Barang masuk Busi NGK Iridium (+10)',
      at: '2026-12-05T04:20:00.000Z',
    });
  });

  it('rejects unauthenticated requests with 401 UNAUTHORIZED', async () => {
    const noToken = await request(app.getHttpServer())
      .get('/api/dashboard')
      .expect(401);
    expect(noToken.body.code).toBe(ErrorCode.UNAUTHORIZED);

    const badToken = await request(app.getHttpServer())
      .get('/api/dashboard')
      .set('Authorization', 'Bearer invalid.jwt.token')
      .expect(401);
    expect(badToken.body.code).toBe(ErrorCode.UNAUTHORIZED);
  });

  it('rejects inactive OWNER and KASIR accounts with 403 USER_INACTIVE', async () => {
    const ownerRes = await request(app.getHttpServer())
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${inactiveOwnerToken}`)
      .expect(403);
    expect(ownerRes.body.code).toBe(ErrorCode.USER_INACTIVE);

    const kasirRes = await request(app.getHttpServer())
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${inactiveKasirToken}`)
      .expect(403);
    expect(kasirRes.body.code).toBe(ErrorCode.USER_INACTIVE);
  });
});
