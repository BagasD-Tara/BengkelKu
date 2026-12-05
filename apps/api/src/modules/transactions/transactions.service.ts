import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  MovementType,
  Prisma,
  TransactionStatus,
} from '@prisma/client';
import { isUUID } from 'class-validator';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import {
  endOfWibDay,
  formatWibDateCompact,
  startOfWibDay,
} from '../../common/utils/date-wib.util';
import { PrismaService } from '../../prisma/prisma.service';
import { CancelTransactionDto } from './dto/cancel-transaction.dto';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { QueryTransactionDto } from './dto/query-transaction.dto';

export const TRANSACTION_INCLUDE = {
  user: { select: { id: true, name: true } },
  items: {
    select: {
      id: true,
      productId: true,
      itemName: true,
      quantity: true,
      unitPrice: true,
      subtotal: true,
    },
  },
} as const;

type TransactionWithRelations = Prisma.TransactionGetPayload<{
  include: typeof TRANSACTION_INCLUDE;
}>;

@Injectable()
export class TransactionsService {
  private readonly logger = new Logger(TransactionsService.name);

  constructor(private readonly prisma: PrismaService) {}

  private formatTransaction(
    tx: TransactionWithRelations,
    cancelledByUser?: { id: string; name: string } | null,
  ) {
    return {
      id: tx.id,
      transactionNumber: tx.transactionNumber,
      transactionDate: tx.transactionDate,
      status: tx.status,
      subtotal: tx.subtotal,
      discount: tx.discount,
      totalAmount: tx.totalAmount,
      paymentMethod: tx.paymentMethod,
      cancelReason: tx.cancelReason,
      cancelledBy: tx.cancelledBy
        ? (cancelledByUser ?? { id: tx.cancelledBy, name: null })
        : null,
      cancelledAt: tx.cancelledAt,
      items: tx.items,
      createdBy: tx.user,
    };
  }

  private async resolveCancelledByUser(
    client: Pick<PrismaService, 'user'> | Prisma.TransactionClient,
    cancelledBy: string | null,
  ): Promise<{ id: string; name: string } | null> {
    if (!cancelledBy) return null;
    return client.user.findUnique({
      where: { id: cancelledBy },
      select: { id: true, name: true },
    });
  }

  async create(
    idempotencyKey: string | undefined,
    dto: CreateTransactionDto,
    userId: string,
  ) {
    const normalizedIdempotencyKey = idempotencyKey?.trim();
    if (!normalizedIdempotencyKey || !isUUID(normalizedIdempotencyKey)) {
      throw new AppException(
        ErrorCode.IDEMPOTENCY_KEY_REQUIRED,
        'Header Idempotency-Key wajib diisi dengan UUID yang valid',
        HttpStatus.BAD_REQUEST,
      );
    }

    if (!Array.isArray(dto.items) || dto.items.length === 0) {
      throw new AppException(
        ErrorCode.VALIDATION_ERROR,
        'Minimal satu item barang wajib disertakan',
        HttpStatus.BAD_REQUEST,
      );
    }

    const discount = dto.discount ?? 0;
    if (!Number.isInteger(discount) || discount < 0) {
      throw new AppException(
        ErrorCode.VALIDATION_ERROR,
        'Diskon harus berupa bilangan bulat tidak negatif',
        HttpStatus.BAD_REQUEST,
      );
    }

    // Gabungkan item duplikat dan urutkan berdasarkan productId untuk mencegah deadlock
    const mergedItemsMap = new Map<string, number>();
    for (const item of dto.items) {
      if (!Number.isInteger(item.quantity) || item.quantity < 1) {
        throw new AppException(
          ErrorCode.VALIDATION_ERROR,
          'Jumlah barang harus berupa bilangan bulat minimal 1',
          HttpStatus.BAD_REQUEST,
        );
      }
      mergedItemsMap.set(
        item.productId,
        (mergedItemsMap.get(item.productId) ?? 0) + item.quantity,
      );
    }
    const sortedItems = [...mergedItemsMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([productId, quantity]) => ({ productId, quantity }));

    let result: {
      replayed: boolean;
      transaction: ReturnType<TransactionsService['formatTransaction']>;
    };

    try {
      result = await this.prisma.$transaction(
        async (tx) => {
          const existing = await tx.transaction.findUnique({
            where: { idempotencyKey: normalizedIdempotencyKey },
            include: TRANSACTION_INCLUDE,
          });

          if (existing) {
            if (existing.userId !== userId) {
              throw new AppException(
                ErrorCode.IDEMPOTENCY_KEY_CONFLICT,
                'Idempotency-Key sudah digunakan oleh pengguna lain',
                HttpStatus.CONFLICT,
              );
            }
            const cancelledByUser = await this.resolveCancelledByUser(
              tx,
              existing.cancelledBy,
            );
            return {
              replayed: true,
              transaction: this.formatTransaction(existing, cancelledByUser),
            };
          }

          const productIds = sortedItems.map((i) => i.productId);
          const products = await tx.product.findMany({
            where: { id: { in: productIds } },
          });

          if (products.length !== productIds.length) {
            const foundIds = new Set(products.map((p) => p.id));
            const missingId = productIds.find((id) => !foundIds.has(id));
            throw new AppException(
              ErrorCode.NOT_FOUND,
              `Barang tidak ditemukan (${missingId})`,
              HttpStatus.NOT_FOUND,
            );
          }

          const productMap = new Map(products.map((p) => [p.id, p]));

          let subtotal = 0;
          const preparedItems = sortedItems.map(({ productId, quantity }) => {
            const product = productMap.get(productId)!;
            if (!product.isActive) {
              throw new AppException(
                ErrorCode.PRODUCT_INACTIVE,
                `Barang ${product.name} sedang nonaktif`,
                HttpStatus.UNPROCESSABLE_ENTITY,
              );
            }
            const unitPrice = product.sellingPrice;
            const itemSubtotal = unitPrice * quantity;
            subtotal += itemSubtotal;
            return {
              productId,
              itemName: product.name,
              quantity,
              unitPrice,
              subtotal: itemSubtotal,
            };
          });

          if (discount > subtotal) {
            throw new AppException(
              ErrorCode.VALIDATION_ERROR,
              'Diskon tidak boleh melebihi subtotal',
              HttpStatus.BAD_REQUEST,
            );
          }
          const totalAmount = subtotal - discount;

          // Kurangi stok secara atomik bersyarat dalam urutan productId (mencegah stok negatif & deadlock)
          const stockAfterMap = new Map<string, number>();
          for (const item of preparedItems) {
            const updated = await tx.product.updateMany({
              where: {
                id: item.productId,
                isActive: true,
                stockQuantity: { gte: item.quantity },
              },
              data: {
                stockQuantity: { decrement: item.quantity },
              },
            });

            if (updated.count === 0) {
              const latest = await tx.product.findUnique({
                where: { id: item.productId },
                select: { name: true, stockQuantity: true, isActive: true },
              });
              if (latest && latest.isActive === false) {
                throw new AppException(
                  ErrorCode.PRODUCT_INACTIVE,
                  `Barang ${latest.name} sedang nonaktif`,
                  HttpStatus.UNPROCESSABLE_ENTITY,
                );
              }
              throw new AppException(
                ErrorCode.INSUFFICIENT_STOCK,
                `Stok ${latest?.name ?? item.itemName} tidak cukup (productId: ${item.productId}). Tersedia ${latest?.stockQuantity ?? 0}.`,
                HttpStatus.CONFLICT,
              );
            }

            const after = await tx.product.findUniqueOrThrow({
              where: { id: item.productId },
              select: { stockQuantity: true },
            });
            if (after.stockQuantity < 0) {
              throw new AppException(
                ErrorCode.INSUFFICIENT_STOCK,
                `Stok ${item.itemName} tidak boleh negatif (productId: ${item.productId}).`,
                HttpStatus.CONFLICT,
              );
            }
            stockAfterMap.set(item.productId, after.stockQuantity);
          }

          const now = new Date();
          const seqResult = await tx.$queryRaw<Array<{ nextval: bigint }>>`
            SELECT nextval('transaction_number_seq')
          `;
          const seqNumber = String(seqResult[0].nextval).padStart(6, '0');
          const transactionNumber = `TRX-${formatWibDateCompact(now)}-${seqNumber}`;

          const created = await tx.transaction.create({
            data: {
              transactionNumber,
              idempotencyKey: normalizedIdempotencyKey,
              userId,
              transactionDate: now,
              subtotal,
              discount,
              totalAmount,
              paymentMethod: dto.paymentMethod,
              status: TransactionStatus.SELESAI,
              items: {
                create: preparedItems,
              },
            },
            include: TRANSACTION_INCLUDE,
          });

          await tx.stockMovement.createMany({
            data: preparedItems.map((item) => ({
              productId: item.productId,
              userId,
              movementType: MovementType.JUAL,
              quantityChange: -item.quantity,
              stockAfter: stockAfterMap.get(item.productId)!,
              referenceId: created.id,
              notes: `Penjualan ${transactionNumber}`,
            })),
          });

          return {
            replayed: false,
            transaction: this.formatTransaction(created),
          };
        },
        {
          maxWait: 5000,
          timeout: 10000,
        },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const rawTarget = error.meta?.target;
        const target = Array.isArray(rawTarget)
          ? rawTarget.join(',')
          : String(rawTarget ?? '');
        if (
          target.includes('idempotency_key') ||
          target.includes('idempotencyKey')
        ) {
          const existing = await this.prisma.transaction.findUnique({
            where: { idempotencyKey: normalizedIdempotencyKey },
            include: TRANSACTION_INCLUDE,
          });
          if (existing) {
            if (existing.userId !== userId) {
              throw new AppException(
                ErrorCode.IDEMPOTENCY_KEY_CONFLICT,
                'Idempotency-Key sudah digunakan oleh pengguna lain',
                HttpStatus.CONFLICT,
              );
            }
            const cancelledByUser = await this.resolveCancelledByUser(
              this.prisma,
              existing.cancelledBy,
            );
            return {
              replayed: true,
              transaction: this.formatTransaction(existing, cancelledByUser),
            };
          }
        }
      }
      throw error;
    }

    if (!result.replayed) {
      this.logger.log(
        `Transaksi ${result.transaction.transactionNumber} dibuat oleh user ${userId}: subtotal=${result.transaction.subtotal} discount=${result.transaction.discount} total=${result.transaction.totalAmount}`,
      );
    }

    return result;
  }

  async findAll(query: QueryTransactionDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.TransactionWhereInput = {};
    if (query.search?.trim()) {
      where.transactionNumber = {
        contains: query.search.trim(),
        mode: 'insensitive',
      };
    }
    if (query.status) {
      where.status = query.status;
    }
    if (query.paymentMethod) {
      where.paymentMethod = query.paymentMethod;
    }
    if (query.startDate || query.endDate) {
      const startDate = query.startDate ? new Date(query.startDate) : undefined;
      const endDate = query.endDate ? new Date(query.endDate) : undefined;

      if (
        (startDate && Number.isNaN(startDate.getTime())) ||
        (endDate && Number.isNaN(endDate.getTime()))
      ) {
        throw new AppException(
          ErrorCode.VALIDATION_ERROR,
          'Format tanggal tidak valid',
          HttpStatus.BAD_REQUEST,
        );
      }

      const start = startDate ? startOfWibDay(startDate) : undefined;
      const end = endDate ? endOfWibDay(endDate) : undefined;

      if (start && end && end.getTime() < start.getTime()) {
        throw new AppException(
          ErrorCode.VALIDATION_ERROR,
          'endDate tidak boleh sebelum startDate',
          HttpStatus.BAD_REQUEST,
        );
      }

      where.transactionDate = {
        ...(start ? { gte: start } : {}),
        ...(end ? { lte: end } : {}),
      };
    }

    const [rows, total] = await Promise.all([
      this.prisma.transaction.findMany({
        where,
        include: TRANSACTION_INCLUDE,
        orderBy: { transactionDate: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.transaction.count({ where }),
    ]);

    const cancelledByIds = [
      ...new Set(
        rows
          .map((row) => row.cancelledBy)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const cancelledByUsers =
      cancelledByIds.length > 0
        ? await this.prisma.user.findMany({
            where: { id: { in: cancelledByIds } },
            select: { id: true, name: true },
          })
        : [];
    const cancelledByMap = new Map(
      cancelledByUsers.map((user) => [user.id, user]),
    );

    return {
      data: rows.map((row) =>
        this.formatTransaction(
          row,
          row.cancelledBy ? (cancelledByMap.get(row.cancelledBy) ?? null) : null,
        ),
      ),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async findOne(id: string) {
    const tx = await this.prisma.transaction.findUnique({
      where: { id },
      include: TRANSACTION_INCLUDE,
    });

    if (!tx) {
      throw new AppException(
        ErrorCode.NOT_FOUND,
        'Transaksi tidak ditemukan',
        HttpStatus.NOT_FOUND,
      );
    }

    const cancelledByUser = await this.resolveCancelledByUser(
      this.prisma,
      tx.cancelledBy,
    );

    return this.formatTransaction(tx, cancelledByUser);
  }

  async cancel(id: string, dto: CancelTransactionDto, userId: string) {
    const reason = typeof dto.reason === 'string' ? dto.reason.trim() : '';
    if (reason.length < 5) {
      throw new AppException(
        ErrorCode.VALIDATION_ERROR,
        'Alasan pembatalan wajib diisi minimal 5 karakter',
        HttpStatus.BAD_REQUEST,
      );
    }

    const result = await this.prisma.$transaction(
      async (tx) => {
        const updated = await tx.transaction.updateMany({
          where: { id, status: TransactionStatus.SELESAI },
          data: {
            status: TransactionStatus.DIBATALKAN,
            cancelReason: reason,
            cancelledBy: userId,
            cancelledAt: new Date(),
          },
        });

        if (updated.count === 0) {
          const existing = await tx.transaction.findUnique({
            where: { id },
            select: { id: true, status: true },
          });
          if (!existing) {
            throw new AppException(
              ErrorCode.NOT_FOUND,
              'Transaksi tidak ditemukan',
              HttpStatus.NOT_FOUND,
            );
          }
          throw new AppException(
            ErrorCode.TRANSACTION_ALREADY_CANCELLED,
            'Transaksi sudah dibatalkan sebelumnya',
            HttpStatus.CONFLICT,
          );
        }

        const cancelledTx = await tx.transaction.findUniqueOrThrow({
          where: { id },
          include: TRANSACTION_INCLUDE,
        });

        const sortedItems = [...cancelledTx.items].sort((a, b) =>
          a.productId.localeCompare(b.productId),
        );

        for (const item of sortedItems) {
          const updatedProduct = await tx.product.update({
            where: { id: item.productId },
            data: { stockQuantity: { increment: item.quantity } },
            select: { stockQuantity: true },
          });

          await tx.stockMovement.create({
            data: {
              productId: item.productId,
              userId,
              movementType: MovementType.BATAL,
              quantityChange: item.quantity,
              stockAfter: updatedProduct.stockQuantity,
              referenceId: cancelledTx.id,
              notes: reason,
            },
          });
        }

        const cancelledByUser = await this.resolveCancelledByUser(
          tx,
          cancelledTx.cancelledBy,
        );

        return this.formatTransaction(cancelledTx, cancelledByUser);
      },
      {
        maxWait: 5000,
        timeout: 10000,
      },
    );

    this.logger.log(
      `Transaksi ${result.transactionNumber} dibatalkan oleh user ${userId}: ${reason}`,
    );

    return result;
  }
}
