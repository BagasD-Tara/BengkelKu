import { HttpStatus } from '@nestjs/common';
import {
  MovementType,
  PaymentMethod,
  Prisma,
  TransactionStatus,
} from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../prisma/prisma.service';
import {
  TRANSACTION_INCLUDE,
  TransactionsService,
} from './transactions.service';
import { endOfWibDay, startOfWibDay } from '../../common/utils/date-wib.util';

describe('TransactionsService', () => {
  let service: TransactionsService;
  let txMock: {
    transaction: {
      findUnique: jest.Mock;
      findUniqueOrThrow: jest.Mock;
      create: jest.Mock;
      updateMany: jest.Mock;
    };
    product: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      findUniqueOrThrow: jest.Mock;
      updateMany: jest.Mock;
      update: jest.Mock;
    };
    stockMovement: {
      createMany: jest.Mock;
      create: jest.Mock;
    };
    user: {
      findUnique: jest.Mock;
    };
    $queryRaw: jest.Mock;
  };
  let prismaMock: {
    $transaction: jest.Mock;
    transaction: {
      findUnique: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
    };
    user: {
      findUnique: jest.Mock;
      findMany: jest.Mock;
    };
  };

  const userId = '11111111-1111-4111-8111-111111111111';
  const otherUserId = '22222222-2222-4222-8222-222222222222';
  const prodA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const prodB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const idempKey = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

  beforeEach(() => {
    txMock = {
      transaction: {
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        create: jest.fn(),
        updateMany: jest.fn(),
      },
      product: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        updateMany: jest.fn(),
        update: jest.fn(),
      },
      stockMovement: {
        createMany: jest.fn(),
        create: jest.fn(),
      },
      user: {
        findUnique: jest.fn(),
      },
      $queryRaw: jest.fn(),
    };

    prismaMock = {
      $transaction: jest.fn((cb: (tx: typeof txMock) => Promise<unknown>) =>
        cb(txMock),
      ),
      transaction: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
      },
      user: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
      },
    };

    service = new TransactionsService(prismaMock as unknown as PrismaService);
  });

  it('rejects missing, blank, or non-UUID Idempotency-Key with 400', async () => {
    for (const invalidKey of [undefined, '', '   ', 'not-a-uuid']) {
      await expect(
        service.create(
          invalidKey,
          {
            items: [{ productId: prodA, quantity: 1 }],
            paymentMethod: PaymentMethod.TUNAI,
          },
          userId,
        ),
      ).rejects.toMatchObject({
        code: ErrorCode.IDEMPOTENCY_KEY_REQUIRED,
        status: HttpStatus.BAD_REQUEST,
      });
    }
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('merges duplicate items, sorts by productId, computes totals from DB prices, decrements stock conditionally, and records JUAL movements atomically', async () => {
    txMock.transaction.findUnique.mockResolvedValue(null);
    txMock.product.findMany.mockResolvedValue([
      { id: prodB, name: 'Busi', sellingPrice: 15000, isActive: true },
      { id: prodA, name: 'Oli 1L', sellingPrice: 40000, isActive: true },
    ]);
    txMock.product.updateMany.mockResolvedValue({ count: 1 });
    txMock.product.findUniqueOrThrow
      .mockResolvedValueOnce({ stockQuantity: 8 })
      .mockResolvedValueOnce({ stockQuantity: 9 });
    txMock.$queryRaw.mockResolvedValue([{ nextval: BigInt(12) }]);
    txMock.transaction.create.mockResolvedValue({
      id: 'tx-1',
      transactionNumber: 'TRX-20261121-000012',
      transactionDate: new Date('2026-11-21T04:00:00.000Z'),
      status: TransactionStatus.SELESAI,
      subtotal: 95000,
      discount: 5000,
      totalAmount: 90000,
      paymentMethod: PaymentMethod.TUNAI,
      cancelReason: null,
      cancelledBy: null,
      cancelledAt: null,
      user: { id: userId, name: 'Budi' },
      items: [
        {
          id: 'i1',
          productId: prodA,
          itemName: 'Oli 1L',
          quantity: 2,
          unitPrice: 40000,
          subtotal: 80000,
        },
        {
          id: 'i2',
          productId: prodB,
          itemName: 'Busi',
          quantity: 1,
          unitPrice: 15000,
          subtotal: 15000,
        },
      ],
    });

    // Pass prodB first, then duplicate prodA -> must merge prodA to qty 2 and lock prodA before prodB
    const result = await service.create(
      `  ${idempKey}  `,
      {
        items: [
          { productId: prodB, quantity: 1 },
          { productId: prodA, quantity: 1 },
          { productId: prodA, quantity: 1 },
        ],
        discount: 5000,
        paymentMethod: PaymentMethod.TUNAI,
      },
      userId,
    );

    expect(prismaMock.$transaction).toHaveBeenCalledWith(
      expect.any(Function),
      { maxWait: 5000, timeout: 10000 },
    );
    expect(txMock.product.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: prodA, isActive: true, stockQuantity: { gte: 2 } },
      data: { stockQuantity: { decrement: 2 } },
    });
    expect(txMock.product.updateMany).toHaveBeenNthCalledWith(2, {
      where: { id: prodB, isActive: true, stockQuantity: { gte: 1 } },
      data: { stockQuantity: { decrement: 1 } },
    });
    expect(txMock.transaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          idempotencyKey: idempKey,
          userId,
          subtotal: 95000,
          discount: 5000,
          totalAmount: 90000,
          paymentMethod: PaymentMethod.TUNAI,
          status: TransactionStatus.SELESAI,
          items: {
            create: [
              {
                productId: prodA,
                itemName: 'Oli 1L',
                quantity: 2,
                unitPrice: 40000,
                subtotal: 80000,
              },
              {
                productId: prodB,
                itemName: 'Busi',
                quantity: 1,
                unitPrice: 15000,
                subtotal: 15000,
              },
            ],
          },
        }),
      }),
    );

    expect(result.replayed).toBe(false);
    expect(result.transaction.subtotal).toBe(95000);
    expect(result.transaction.discount).toBe(5000);
    expect(result.transaction.totalAmount).toBe(90000);
    expect(txMock.stockMovement.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          productId: prodA,
          userId,
          movementType: MovementType.JUAL,
          quantityChange: -2,
          stockAfter: 8,
          referenceId: 'tx-1',
        }),
        expect.objectContaining({
          productId: prodB,
          userId,
          movementType: MovementType.JUAL,
          quantityChange: -1,
          stockAfter: 9,
          referenceId: 'tx-1',
        }),
      ],
    });
  });

  it('defaults discount to 0 when omitted and allows discount equal to subtotal (totalAmount = 0)', async () => {
    txMock.transaction.findUnique.mockResolvedValue(null);
    txMock.product.findMany.mockResolvedValue([
      { id: prodA, name: 'Oli 1L', sellingPrice: 40000, isActive: true },
    ]);
    txMock.product.updateMany.mockResolvedValue({ count: 1 });
    txMock.product.findUniqueOrThrow.mockResolvedValue({ stockQuantity: 0 });
    txMock.$queryRaw.mockResolvedValue([{ nextval: BigInt(1) }]);
    txMock.transaction.create.mockResolvedValue({
      id: 'tx-full-disc',
      transactionNumber: 'TRX-20261121-000001',
      transactionDate: new Date('2026-11-21T04:00:00.000Z'),
      status: TransactionStatus.SELESAI,
      subtotal: 40000,
      discount: 40000,
      totalAmount: 0,
      paymentMethod: PaymentMethod.TUNAI,
      cancelReason: null,
      cancelledBy: null,
      cancelledAt: null,
      user: { id: userId, name: 'Budi' },
      items: [
        {
          id: 'i1',
          productId: prodA,
          itemName: 'Oli 1L',
          quantity: 1,
          unitPrice: 40000,
          subtotal: 40000,
        },
      ],
    });

    const res = await service.create(
      idempKey,
      {
        items: [{ productId: prodA, quantity: 1 }],
        discount: 40000,
        paymentMethod: PaymentMethod.TUNAI,
      },
      userId,
    );

    expect(res.transaction.subtotal).toBe(40000);
    expect(res.transaction.discount).toBe(40000);
    expect(res.transaction.totalAmount).toBe(0);
    expect(txMock.stockMovement.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ stockAfter: 0, quantityChange: -1 })],
    });
  });

  it('throws 400 VALIDATION_ERROR when discount exceeds subtotal or is negative without touching stock', async () => {
    await expect(
      service.create(
        idempKey,
        {
          items: [{ productId: prodA, quantity: 1 }],
          discount: -500,
          paymentMethod: PaymentMethod.TUNAI,
        },
        userId,
      ),
    ).rejects.toMatchObject({
      code: ErrorCode.VALIDATION_ERROR,
      status: HttpStatus.BAD_REQUEST,
    });
    expect(prismaMock.$transaction).not.toHaveBeenCalled();

    txMock.transaction.findUnique.mockResolvedValue(null);
    txMock.product.findMany.mockResolvedValue([
      { id: prodA, name: 'Oli 1L', sellingPrice: 40000, isActive: true },
    ]);

    await expect(
      service.create(
        idempKey,
        {
          items: [{ productId: prodA, quantity: 1 }],
          discount: 40001,
          paymentMethod: PaymentMethod.TUNAI,
        },
        userId,
      ),
    ).rejects.toMatchObject({
      code: ErrorCode.VALIDATION_ERROR,
      status: HttpStatus.BAD_REQUEST,
    });

    expect(txMock.product.updateMany).not.toHaveBeenCalled();
    expect(txMock.transaction.create).not.toHaveBeenCalled();
    expect(txMock.stockMovement.createMany).not.toHaveBeenCalled();
  });

  it('throws 404 NOT_FOUND when any product does not exist without modifying stock', async () => {
    txMock.transaction.findUnique.mockResolvedValue(null);
    txMock.product.findMany.mockResolvedValue([
      { id: prodA, name: 'Oli 1L', sellingPrice: 40000, isActive: true },
    ]);

    await expect(
      service.create(
        idempKey,
        {
          items: [
            { productId: prodA, quantity: 1 },
            { productId: prodB, quantity: 1 },
          ],
          paymentMethod: PaymentMethod.TUNAI,
        },
        userId,
      ),
    ).rejects.toMatchObject({
      code: ErrorCode.NOT_FOUND,
      status: HttpStatus.NOT_FOUND,
    });

    expect(txMock.product.updateMany).not.toHaveBeenCalled();
    expect(txMock.transaction.create).not.toHaveBeenCalled();
  });

  it('replays existing transaction with replayed=true for same user', async () => {
    txMock.transaction.findUnique.mockResolvedValue({
      id: 'tx-1',
      userId,
      transactionNumber: 'TRX-20261121-000001',
      transactionDate: new Date(),
      status: TransactionStatus.SELESAI,
      subtotal: 40000,
      discount: 0,
      totalAmount: 40000,
      paymentMethod: PaymentMethod.QRIS,
      cancelReason: null,
      cancelledBy: null,
      cancelledAt: null,
      user: { id: userId, name: 'Budi' },
      items: [],
    });

    const result = await service.create(
      idempKey,
      {
        items: [{ productId: prodA, quantity: 1 }],
        paymentMethod: PaymentMethod.QRIS,
      },
      userId,
    );

    expect(result.replayed).toBe(true);
    expect(txMock.product.updateMany).not.toHaveBeenCalled();
  });

  it('handles concurrent P2002 on idempotency_key by replaying for same user or throwing 409 for another user', async () => {
    const p2002Error = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed',
      {
        code: 'P2002',
        clientVersion: '6.0.0',
        meta: { target: ['idempotency_key'] },
      },
    );

    prismaMock.$transaction.mockRejectedValueOnce(p2002Error);
    prismaMock.transaction.findUnique.mockResolvedValueOnce({
      id: 'tx-race',
      userId,
      transactionNumber: 'TRX-20261121-000099',
      transactionDate: new Date(),
      status: TransactionStatus.SELESAI,
      subtotal: 40000,
      discount: 0,
      totalAmount: 40000,
      paymentMethod: PaymentMethod.TUNAI,
      cancelReason: null,
      cancelledBy: null,
      cancelledAt: null,
      user: { id: userId, name: 'Budi' },
      items: [],
    });

    const replayed = await service.create(
      idempKey,
      {
        items: [{ productId: prodA, quantity: 1 }],
        paymentMethod: PaymentMethod.TUNAI,
      },
      userId,
    );
    expect(replayed.replayed).toBe(true);
    expect(replayed.transaction.id).toBe('tx-race');

    prismaMock.$transaction.mockRejectedValueOnce(p2002Error);
    prismaMock.transaction.findUnique.mockResolvedValueOnce({
      id: 'tx-race',
      userId: otherUserId,
      user: { id: otherUserId, name: 'Ani' },
      items: [],
    });

    await expect(
      service.create(
        idempKey,
        {
          items: [{ productId: prodA, quantity: 1 }],
          paymentMethod: PaymentMethod.TUNAI,
        },
        userId,
      ),
    ).rejects.toMatchObject({
      code: ErrorCode.IDEMPOTENCY_KEY_CONFLICT,
      status: HttpStatus.CONFLICT,
    });
  });

  it('throws 409 IDEMPOTENCY_KEY_CONFLICT when key belongs to another user', async () => {
    txMock.transaction.findUnique.mockResolvedValue({
      id: 'tx-1',
      userId: otherUserId,
      user: { id: otherUserId, name: 'Ani' },
      items: [],
    });

    await expect(
      service.create(
        idempKey,
        {
          items: [{ productId: prodA, quantity: 1 }],
          paymentMethod: PaymentMethod.TUNAI,
        },
        userId,
      ),
    ).rejects.toMatchObject({
      code: ErrorCode.IDEMPOTENCY_KEY_CONFLICT,
      status: HttpStatus.CONFLICT,
    });
  });

  it('throws 409 INSUFFICIENT_STOCK with productId and available stock when conditional stock update returns count 0', async () => {
    txMock.transaction.findUnique.mockResolvedValue(null);
    txMock.product.findMany.mockResolvedValue([
      { id: prodA, name: 'Oli 1L', sellingPrice: 40000, isActive: true },
    ]);
    txMock.product.updateMany.mockResolvedValue({ count: 0 });
    txMock.product.findUnique.mockResolvedValue({
      name: 'Oli 1L',
      stockQuantity: 1,
      isActive: true,
    });

    try {
      await service.create(
        idempKey,
        {
          items: [{ productId: prodA, quantity: 5 }],
          paymentMethod: PaymentMethod.TUNAI,
        },
        userId,
      );
      fail('Expected AppException');
    } catch (e) {
      expect(e).toBeInstanceOf(AppException);
      expect((e as AppException).code).toBe(ErrorCode.INSUFFICIENT_STOCK);
      expect((e as AppException).getStatus()).toBe(HttpStatus.CONFLICT);
      expect((e as AppException).message).toContain(prodA);
      expect((e as AppException).message).toContain('Tersedia 1');
    }

    expect(txMock.transaction.create).not.toHaveBeenCalled();
    expect(txMock.stockMovement.createMany).not.toHaveBeenCalled();
  });

  it('rejects negative stockAfter defensively with 409 INSUFFICIENT_STOCK', async () => {
    txMock.transaction.findUnique.mockResolvedValue(null);
    txMock.product.findMany.mockResolvedValue([
      { id: prodA, name: 'Oli 1L', sellingPrice: 40000, isActive: true },
    ]);
    txMock.product.updateMany.mockResolvedValue({ count: 1 });
    txMock.product.findUniqueOrThrow.mockResolvedValue({ stockQuantity: -1 });

    await expect(
      service.create(
        idempKey,
        {
          items: [{ productId: prodA, quantity: 2 }],
          paymentMethod: PaymentMethod.TUNAI,
        },
        userId,
      ),
    ).rejects.toMatchObject({
      code: ErrorCode.INSUFFICIENT_STOCK,
      status: HttpStatus.CONFLICT,
    });

    expect(txMock.transaction.create).not.toHaveBeenCalled();
    expect(txMock.stockMovement.createMany).not.toHaveBeenCalled();
  });

  it('throws 422 PRODUCT_INACTIVE when product is inactive upfront or deactivated concurrently', async () => {
    txMock.transaction.findUnique.mockResolvedValue(null);
    txMock.product.findMany.mockResolvedValue([
      { id: prodA, name: 'Oli Lama', sellingPrice: 40000, isActive: false },
    ]);

    await expect(
      service.create(
        idempKey,
        {
          items: [{ productId: prodA, quantity: 1 }],
          paymentMethod: PaymentMethod.TUNAI,
        },
        userId,
      ),
    ).rejects.toMatchObject({
      code: ErrorCode.PRODUCT_INACTIVE,
      status: HttpStatus.UNPROCESSABLE_ENTITY,
    });
    expect(txMock.product.updateMany).not.toHaveBeenCalled();

    // Concurrent deactivation between findMany and updateMany
    txMock.product.findMany.mockResolvedValue([
      { id: prodA, name: 'Oli Lama', sellingPrice: 40000, isActive: true },
    ]);
    txMock.product.updateMany.mockResolvedValue({ count: 0 });
    txMock.product.findUnique.mockResolvedValue({
      name: 'Oli Lama',
      stockQuantity: 10,
      isActive: false,
    });

    await expect(
      service.create(
        idempKey,
        {
          items: [{ productId: prodA, quantity: 1 }],
          paymentMethod: PaymentMethod.TUNAI,
        },
        userId,
      ),
    ).rejects.toMatchObject({
      code: ErrorCode.PRODUCT_INACTIVE,
      status: HttpStatus.UNPROCESSABLE_ENTITY,
    });
  });

  describe('cancel', () => {
    it('cancels SELESAI transaction atomically, records reason/user/timestamp, restores stock in productId order, and logs BATAL movements', async () => {
      const cancelledAt = new Date('2026-12-05T04:00:00.000Z');
      txMock.transaction.updateMany.mockResolvedValueOnce({ count: 1 });
      txMock.transaction.findUniqueOrThrow.mockResolvedValueOnce({
        id: 'tx-1',
        transactionNumber: 'TRX-20261205-000001',
        transactionDate: new Date('2026-12-05T03:00:00.000Z'),
        status: TransactionStatus.DIBATALKAN,
        subtotal: 100000,
        discount: 5000,
        totalAmount: 95000,
        paymentMethod: PaymentMethod.TUNAI,
        cancelReason: 'Salah barang',
        cancelledBy: otherUserId,
        cancelledAt,
        user: { id: userId, name: 'Budi Kasir' },
        items: [
          {
            id: 'i2',
            productId: prodB,
            itemName: 'Busi',
            quantity: 3,
            unitPrice: 20000,
            subtotal: 60000,
          },
          {
            id: 'i1',
            productId: prodA,
            itemName: 'Oli 1L',
            quantity: 2,
            unitPrice: 20000,
            subtotal: 40000,
          },
        ],
      });
      txMock.product.update
        .mockResolvedValueOnce({ stockQuantity: 10 })
        .mockResolvedValueOnce({ stockQuantity: 8 });
      txMock.user.findUnique.mockResolvedValueOnce({
        id: otherUserId,
        name: 'Owner Bengkel',
      });

      const cancelled = await service.cancel(
        'tx-1',
        { reason: '  Salah barang  ' },
        otherUserId,
      );

      expect(prismaMock.$transaction).toHaveBeenCalledWith(
        expect.any(Function),
        { maxWait: 5000, timeout: 10000 },
      );
      expect(txMock.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: 'tx-1', status: TransactionStatus.SELESAI },
        data: {
          status: TransactionStatus.DIBATALKAN,
          cancelReason: 'Salah barang',
          cancelledBy: otherUserId,
          cancelledAt: expect.any(Date),
        },
      });
      // Restores stock in deterministic productId order (prodA before prodB)
      expect(txMock.product.update).toHaveBeenNthCalledWith(1, {
        where: { id: prodA },
        data: { stockQuantity: { increment: 2 } },
        select: { stockQuantity: true },
      });
      expect(txMock.product.update).toHaveBeenNthCalledWith(2, {
        where: { id: prodB },
        data: { stockQuantity: { increment: 3 } },
        select: { stockQuantity: true },
      });
      expect(txMock.stockMovement.create).toHaveBeenNthCalledWith(1, {
        data: {
          productId: prodA,
          userId: otherUserId,
          movementType: MovementType.BATAL,
          quantityChange: 2,
          stockAfter: 10,
          referenceId: 'tx-1',
          notes: 'Salah barang',
        },
      });
      expect(txMock.stockMovement.create).toHaveBeenNthCalledWith(2, {
        data: {
          productId: prodB,
          userId: otherUserId,
          movementType: MovementType.BATAL,
          quantityChange: 3,
          stockAfter: 8,
          referenceId: 'tx-1',
          notes: 'Salah barang',
        },
      });
      expect(cancelled).toMatchObject({
        id: 'tx-1',
        status: TransactionStatus.DIBATALKAN,
        cancelReason: 'Salah barang',
        cancelledBy: { id: otherUserId, name: 'Owner Bengkel' },
        cancelledAt,
        createdBy: { id: userId, name: 'Budi Kasir' },
      });
    });

    it('rejects empty, whitespace-only, or too-short reason with 400 VALIDATION_ERROR before opening a DB transaction', async () => {
      for (const invalidReason of ['', '     ', 'abcd', '  abc  ']) {
        await expect(
          service.cancel('tx-1', { reason: invalidReason }, otherUserId),
        ).rejects.toMatchObject({
          code: ErrorCode.VALIDATION_ERROR,
          status: HttpStatus.BAD_REQUEST,
        });
      }
      expect(prismaMock.$transaction).not.toHaveBeenCalled();
    });

    it('throws 404 NOT_FOUND when transaction does not exist without touching stock or movements', async () => {
      txMock.transaction.updateMany.mockResolvedValueOnce({ count: 0 });
      txMock.transaction.findUnique.mockResolvedValueOnce(null);

      await expect(
        service.cancel('missing-tx', { reason: 'Salah input item' }, otherUserId),
      ).rejects.toMatchObject({
        code: ErrorCode.NOT_FOUND,
        status: HttpStatus.NOT_FOUND,
        message: 'Transaksi tidak ditemukan',
      });

      expect(txMock.product.update).not.toHaveBeenCalled();
      expect(txMock.stockMovement.create).not.toHaveBeenCalled();
    });

    it('throws 409 TRANSACTION_ALREADY_CANCELLED on second cancel without restoring stock again', async () => {
      txMock.transaction.updateMany.mockResolvedValueOnce({ count: 0 });
      txMock.transaction.findUnique.mockResolvedValueOnce({
        id: 'tx-1',
        status: TransactionStatus.DIBATALKAN,
      });

      await expect(
        service.cancel('tx-1', { reason: 'Batalkan lagi' }, otherUserId),
      ).rejects.toMatchObject({
        code: ErrorCode.TRANSACTION_ALREADY_CANCELLED,
        status: HttpStatus.CONFLICT,
        message: 'Transaksi sudah dibatalkan sebelumnya',
      });

      expect(txMock.product.update).not.toHaveBeenCalled();
      expect(txMock.stockMovement.create).not.toHaveBeenCalled();
    });

    it('falls back to cancelledBy name=null if cancelling user record is not found', async () => {
      txMock.transaction.updateMany.mockResolvedValueOnce({ count: 1 });
      txMock.transaction.findUniqueOrThrow.mockResolvedValueOnce({
        id: 'tx-1',
        transactionNumber: 'TRX-20261205-000002',
        transactionDate: new Date(),
        status: TransactionStatus.DIBATALKAN,
        subtotal: 20000,
        discount: 0,
        totalAmount: 20000,
        paymentMethod: PaymentMethod.TUNAI,
        cancelReason: 'Batal oleh owner',
        cancelledBy: otherUserId,
        cancelledAt: new Date(),
        user: { id: userId, name: 'Budi Kasir' },
        items: [],
      });
      txMock.user.findUnique.mockResolvedValueOnce(null);

      const cancelled = await service.cancel(
        'tx-1',
        { reason: 'Batal oleh owner' },
        otherUserId,
      );

      expect(cancelled.cancelledBy).toEqual({ id: otherUserId, name: null });
    });
  });

  describe('findAll', () => {
    const sampleSelesaiRow = {
      id: 'tx-1',
      transactionNumber: 'TRX-20261201-000001',
      transactionDate: new Date('2026-12-01T04:00:00.000Z'),
      status: TransactionStatus.SELESAI,
      subtotal: 80000,
      discount: 5000,
      totalAmount: 75000,
      paymentMethod: PaymentMethod.TUNAI,
      cancelReason: null,
      cancelledBy: null,
      cancelledAt: null,
      user: { id: userId, name: 'Budi Kasir' },
      items: [
        {
          id: 'item-1',
          productId: prodA,
          itemName: 'Oli 1L',
          quantity: 2,
          unitPrice: 40000,
          subtotal: 80000,
        },
      ],
    };

    it('returns paginated transactions ordered newest-first with defaults and skips user lookup when none are cancelled', async () => {
      prismaMock.transaction.findMany.mockResolvedValue([sampleSelesaiRow]);
      prismaMock.transaction.count.mockResolvedValue(1);

      const res = await service.findAll({});

      expect(prismaMock.transaction.findMany).toHaveBeenCalledWith({
        where: {},
        include: TRANSACTION_INCLUDE,
        orderBy: { transactionDate: 'desc' },
        skip: 0,
        take: 20,
      });
      expect(prismaMock.transaction.count).toHaveBeenCalledWith({ where: {} });
      expect(prismaMock.user.findMany).not.toHaveBeenCalled();
      expect(res).toEqual({
        data: [
          {
            id: 'tx-1',
            transactionNumber: 'TRX-20261201-000001',
            transactionDate: sampleSelesaiRow.transactionDate,
            status: TransactionStatus.SELESAI,
            subtotal: 80000,
            discount: 5000,
            totalAmount: 75000,
            paymentMethod: PaymentMethod.TUNAI,
            cancelReason: null,
            cancelledBy: null,
            cancelledAt: null,
            items: sampleSelesaiRow.items,
            createdBy: { id: userId, name: 'Budi Kasir' },
          },
        ],
        meta: {
          page: 1,
          limit: 20,
          total: 1,
          totalPages: 1,
        },
      });
    });

    it('returns totalPages=1 when result set is empty', async () => {
      prismaMock.transaction.findMany.mockResolvedValue([]);
      prismaMock.transaction.count.mockResolvedValue(0);

      const res = await service.findAll({ page: 1, limit: 10 });

      expect(res).toEqual({
        data: [],
        meta: {
          page: 1,
          limit: 10,
          total: 0,
          totalPages: 1,
        },
      });
    });

    it('applies search (trimmed, case-insensitive), status, paymentMethod, WIB startDate/endDate, and pagination', async () => {
      prismaMock.transaction.findMany.mockResolvedValue([]);
      prismaMock.transaction.count.mockResolvedValue(25);

      const res = await service.findAll({
        page: 2,
        limit: 10,
        search: '  trx-20261201  ',
        status: TransactionStatus.SELESAI,
        paymentMethod: PaymentMethod.QRIS,
        startDate: '2026-12-01',
        endDate: '2026-12-05',
      });

      const expectedWhere = {
        transactionNumber: {
          contains: 'trx-20261201',
          mode: 'insensitive',
        },
        status: TransactionStatus.SELESAI,
        paymentMethod: PaymentMethod.QRIS,
        transactionDate: {
          gte: startOfWibDay(new Date('2026-12-01')),
          lte: endOfWibDay(new Date('2026-12-05')),
        },
      };

      expect(prismaMock.transaction.findMany).toHaveBeenCalledWith({
        where: expectedWhere,
        include: TRANSACTION_INCLUDE,
        orderBy: { transactionDate: 'desc' },
        skip: 10,
        take: 10,
      });
      expect(prismaMock.transaction.count).toHaveBeenCalledWith({
        where: expectedWhere,
      });
      expect(res.meta).toEqual({
        page: 2,
        limit: 10,
        total: 25,
        totalPages: 3,
      });
    });

    it('supports single-bound date filters (startDate only or endDate only) and ignores whitespace-only search', async () => {
      prismaMock.transaction.findMany.mockResolvedValue([]);
      prismaMock.transaction.count.mockResolvedValue(0);

      await service.findAll({ search: '   ', startDate: '2026-12-01' });
      expect(prismaMock.transaction.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: {
            transactionDate: {
              gte: startOfWibDay(new Date('2026-12-01')),
            },
          },
        }),
      );

      await service.findAll({ endDate: '2026-12-05' });
      expect(prismaMock.transaction.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: {
            transactionDate: {
              lte: endOfWibDay(new Date('2026-12-05')),
            },
          },
        }),
      );
    });

    it('rejects invalid date format or endDate < startDate with 400 VALIDATION_ERROR', async () => {
      await expect(
        service.findAll({ startDate: 'invalid-date' }),
      ).rejects.toMatchObject({
        code: ErrorCode.VALIDATION_ERROR,
        status: HttpStatus.BAD_REQUEST,
      });

      await expect(
        service.findAll({ startDate: '2026-12-10', endDate: '2026-12-01' }),
      ).rejects.toMatchObject({
        code: ErrorCode.VALIDATION_ERROR,
        status: HttpStatus.BAD_REQUEST,
        message: 'endDate tidak boleh sebelum startDate',
      });

      expect(prismaMock.transaction.findMany).not.toHaveBeenCalled();
    });

    it('batch-resolves cancelledBy users for cancelled transactions and falls back to name=null if missing', async () => {
      const missingUserId = '33333333-3333-4333-8333-333333333333';
      prismaMock.transaction.findMany.mockResolvedValue([
        {
          ...sampleSelesaiRow,
          id: 'tx-cancel-1',
          status: TransactionStatus.DIBATALKAN,
          cancelReason: 'Salah input',
          cancelledBy: otherUserId,
          cancelledAt: new Date('2026-12-01T05:00:00.000Z'),
        },
        {
          ...sampleSelesaiRow,
          id: 'tx-cancel-2',
          status: TransactionStatus.DIBATALKAN,
          cancelReason: 'Duplikat',
          cancelledBy: otherUserId,
          cancelledAt: new Date('2026-12-01T06:00:00.000Z'),
        },
        {
          ...sampleSelesaiRow,
          id: 'tx-cancel-3',
          status: TransactionStatus.DIBATALKAN,
          cancelReason: 'Retur',
          cancelledBy: missingUserId,
          cancelledAt: new Date('2026-12-01T07:00:00.000Z'),
        },
      ]);
      prismaMock.transaction.count.mockResolvedValue(3);
      prismaMock.user.findMany.mockResolvedValue([
        { id: otherUserId, name: 'Owner Bengkel' },
      ]);

      const res = await service.findAll({
        status: TransactionStatus.DIBATALKAN,
      });

      expect(prismaMock.user.findMany).toHaveBeenCalledTimes(1);
      expect(prismaMock.user.findMany).toHaveBeenCalledWith({
        where: { id: { in: [otherUserId, missingUserId] } },
        select: { id: true, name: true },
      });
      expect(res.data[0].cancelledBy).toEqual({
        id: otherUserId,
        name: 'Owner Bengkel',
      });
      expect(res.data[1].cancelledBy).toEqual({
        id: otherUserId,
        name: 'Owner Bengkel',
      });
      expect(res.data[2].cancelledBy).toEqual({
        id: missingUserId,
        name: null,
      });
    });
  });

  describe('findOne', () => {
    it('returns transaction detail with items (rincian) and createdBy (pencatat) for SELESAI transaction', async () => {
      const txDate = new Date('2026-12-01T04:00:00.000Z');
      prismaMock.transaction.findUnique.mockResolvedValue({
        id: 'tx-1',
        transactionNumber: 'TRX-20261201-000001',
        transactionDate: txDate,
        status: TransactionStatus.SELESAI,
        subtotal: 80000,
        discount: 5000,
        totalAmount: 75000,
        paymentMethod: PaymentMethod.TRANSFER,
        cancelReason: null,
        cancelledBy: null,
        cancelledAt: null,
        user: { id: userId, name: 'Budi Kasir' },
        items: [
          {
            id: 'item-1',
            productId: prodA,
            itemName: 'Oli 1L',
            quantity: 2,
            unitPrice: 40000,
            subtotal: 80000,
          },
        ],
      });

      const res = await service.findOne('tx-1');

      expect(prismaMock.transaction.findUnique).toHaveBeenCalledWith({
        where: { id: 'tx-1' },
        include: TRANSACTION_INCLUDE,
      });
      expect(prismaMock.user.findUnique).not.toHaveBeenCalled();
      expect(res).toEqual({
        id: 'tx-1',
        transactionNumber: 'TRX-20261201-000001',
        transactionDate: txDate,
        status: TransactionStatus.SELESAI,
        subtotal: 80000,
        discount: 5000,
        totalAmount: 75000,
        paymentMethod: PaymentMethod.TRANSFER,
        cancelReason: null,
        cancelledBy: null,
        cancelledAt: null,
        items: [
          {
            id: 'item-1',
            productId: prodA,
            itemName: 'Oli 1L',
            quantity: 2,
            unitPrice: 40000,
            subtotal: 80000,
          },
        ],
        createdBy: { id: userId, name: 'Budi Kasir' },
      });
    });

    it('resolves cancelledBy user name for DIBATALKAN transaction and falls back to name=null if user not found', async () => {
      const cancelledAt = new Date('2026-12-01T05:00:00.000Z');
      prismaMock.transaction.findUnique.mockResolvedValue({
        id: 'tx-cancel',
        transactionNumber: 'TRX-20261201-000002',
        transactionDate: new Date('2026-12-01T04:00:00.000Z'),
        status: TransactionStatus.DIBATALKAN,
        subtotal: 40000,
        discount: 0,
        totalAmount: 40000,
        paymentMethod: PaymentMethod.TUNAI,
        cancelReason: 'Salah input qty',
        cancelledBy: otherUserId,
        cancelledAt,
        user: { id: userId, name: 'Budi Kasir' },
        items: [],
      });
      prismaMock.user.findUnique.mockResolvedValueOnce({
        id: otherUserId,
        name: 'Owner Bengkel',
      });

      const res = await service.findOne('tx-cancel');
      expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
        where: { id: otherUserId },
        select: { id: true, name: true },
      });
      expect(res.cancelledBy).toEqual({
        id: otherUserId,
        name: 'Owner Bengkel',
      });
      expect(res.cancelReason).toBe('Salah input qty');
      expect(res.cancelledAt).toEqual(cancelledAt);

      prismaMock.user.findUnique.mockResolvedValueOnce(null);
      const fallback = await service.findOne('tx-cancel');
      expect(fallback.cancelledBy).toEqual({
        id: otherUserId,
        name: null,
      });
    });

    it('throws 404 NOT_FOUND when transaction does not exist', async () => {
      prismaMock.transaction.findUnique.mockResolvedValue(null);

      await expect(service.findOne('missing-tx')).rejects.toMatchObject({
        code: ErrorCode.NOT_FOUND,
        status: HttpStatus.NOT_FOUND,
        message: 'Transaksi tidak ditemukan',
      });
    });
  });
});

