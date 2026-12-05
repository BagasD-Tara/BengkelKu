import { HttpStatus } from '@nestjs/common';
import { MovementType } from '@prisma/client';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../prisma/prisma.service';
import { STOCK_MOVEMENT_INCLUDE, StockService } from './stock.service';

const PRODUCT_ID = '55555555-5555-4555-8555-555555555555';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const MOVEMENT_ID = 'aaaa1111-1111-4111-8111-111111111111';

const sampleMovement = {
  id: MOVEMENT_ID,
  productId: PRODUCT_ID,
  userId: USER_ID,
  movementType: MovementType.MASUK,
  quantityChange: 10,
  stockAfter: 25,
  unitCost: 35000,
  referenceId: null,
  notes: 'Restock distributor',
  createdAt: new Date('2026-11-21T03:00:00.000Z'),
  product: {
    id: PRODUCT_ID,
    code: 'OLI-001',
    name: 'Oli Mesin Yamalube 1L',
    unit: 'botol',
  },
  user: {
    id: USER_ID,
    name: 'Budi Kasir',
  },
};

describe('StockService', () => {
  let service: StockService;
  let txMock: {
    product: {
      findUnique: jest.Mock;
      update: jest.Mock;
    };
    stockMovement: {
      create: jest.Mock;
    };
  };
  let prismaMock: {
    stockMovement: {
      findMany: jest.Mock;
      count: jest.Mock;
    };
    $transaction: jest.Mock;
  };

  beforeEach(() => {
    txMock = {
      product: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      stockMovement: {
        create: jest.fn(),
      },
    };
    prismaMock = {
      stockMovement: {
        findMany: jest.fn(),
        count: jest.fn(),
      },
      $transaction: jest.fn(
        (
          cb: (tx: typeof txMock) => Promise<unknown>,
          _opts?: { maxWait?: number; timeout?: number },
        ) => cb(txMock),
      ),
    };
    service = new StockService(prismaMock as unknown as PrismaService);
  });

  describe('recordStockInTx', () => {
    it('atomically increments stockQuantity and creates MASUK movement with stockAfter and trimmed notes', async () => {
      txMock.product.update.mockResolvedValue({
        id: PRODUCT_ID,
        stockQuantity: 25,
      });
      txMock.stockMovement.create.mockResolvedValue(sampleMovement);

      const res = await service.recordStockInTx(txMock as never, {
        productId: PRODUCT_ID,
        userId: USER_ID,
        quantity: 10,
        unitCost: 35000,
        notes: '  Restock distributor  ',
      });

      expect(txMock.product.update).toHaveBeenCalledWith({
        where: { id: PRODUCT_ID },
        data: { stockQuantity: { increment: 10 } },
        select: { id: true, stockQuantity: true },
      });
      expect(txMock.stockMovement.create).toHaveBeenCalledWith({
        data: {
          productId: PRODUCT_ID,
          userId: USER_ID,
          movementType: MovementType.MASUK,
          quantityChange: 10,
          stockAfter: 25,
          unitCost: 35000,
          notes: 'Restock distributor',
        },
        include: STOCK_MOVEMENT_INCLUDE,
      });
      expect(res).toEqual(sampleMovement);
    });

    it('normalizes whitespace-only or missing notes to null', async () => {
      txMock.product.update.mockResolvedValue({
        id: PRODUCT_ID,
        stockQuantity: 15,
      });
      txMock.stockMovement.create.mockResolvedValue({
        ...sampleMovement,
        stockAfter: 15,
        notes: null,
      });

      await service.recordStockInTx(txMock as never, {
        productId: PRODUCT_ID,
        userId: USER_ID,
        quantity: 5,
        unitCost: 35000,
        notes: '   ',
      });

      expect(txMock.stockMovement.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ notes: null }),
        }),
      );
    });
  });

  describe('stockIn', () => {
    it('runs inside $transaction with timeout, increments stock, and records MASUK movement without touching purchasePrice', async () => {
      txMock.product.findUnique.mockResolvedValue({
        id: PRODUCT_ID,
        code: 'OLI-001',
        name: 'Oli Mesin Yamalube 1L',
        isActive: true,
      });
      txMock.product.update.mockResolvedValue({
        id: PRODUCT_ID,
        stockQuantity: 25,
      });
      txMock.stockMovement.create.mockResolvedValue(sampleMovement);

      const res = await service.stockIn(
        {
          productId: PRODUCT_ID,
          quantity: 10,
          unitCost: 36000,
          notes: '  Restock distributor  ',
        },
        USER_ID,
      );

      expect(prismaMock.$transaction).toHaveBeenCalledWith(
        expect.any(Function),
        { maxWait: 5000, timeout: 10000 },
      );
      expect(txMock.product.update).toHaveBeenCalledWith({
        where: { id: PRODUCT_ID },
        data: { stockQuantity: { increment: 10 } },
        select: { id: true, stockQuantity: true },
      });
      expect(txMock.stockMovement.create).toHaveBeenCalledWith({
        data: {
          productId: PRODUCT_ID,
          userId: USER_ID,
          movementType: MovementType.MASUK,
          quantityChange: 10,
          stockAfter: 25,
          unitCost: 36000,
          notes: 'Restock distributor',
        },
        include: STOCK_MOVEMENT_INCLUDE,
      });
      expect(res).toEqual(sampleMovement);
    });

    it('throws 404 NOT_FOUND when product does not exist', async () => {
      txMock.product.findUnique.mockResolvedValue(null);

      await expect(
        service.stockIn(
          { productId: PRODUCT_ID, quantity: 5, unitCost: 30000 },
          USER_ID,
        ),
      ).rejects.toMatchObject({
        code: ErrorCode.NOT_FOUND,
        status: HttpStatus.NOT_FOUND,
      });

      expect(txMock.product.update).not.toHaveBeenCalled();
      expect(txMock.stockMovement.create).not.toHaveBeenCalled();
    });

    it('throws 422 PRODUCT_INACTIVE when product is inactive', async () => {
      txMock.product.findUnique.mockResolvedValue({
        id: PRODUCT_ID,
        code: 'OLI-OLD',
        name: 'Oli Lama',
        isActive: false,
      });

      await expect(
        service.stockIn(
          { productId: PRODUCT_ID, quantity: 5, unitCost: 30000 },
          USER_ID,
        ),
      ).rejects.toMatchObject({
        code: ErrorCode.PRODUCT_INACTIVE,
        status: HttpStatus.UNPROCESSABLE_ENTITY,
      });

      expect(txMock.product.update).not.toHaveBeenCalled();
      expect(txMock.stockMovement.create).not.toHaveBeenCalled();
    });
  });

  describe('findMovements', () => {
    it('returns paginated movements ordered by createdAt desc with defaults', async () => {
      prismaMock.stockMovement.findMany.mockResolvedValue([sampleMovement]);
      prismaMock.stockMovement.count.mockResolvedValue(1);

      const res = await service.findMovements({});

      expect(prismaMock.stockMovement.findMany).toHaveBeenCalledWith({
        where: {},
        include: STOCK_MOVEMENT_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip: 0,
        take: 20,
      });
      expect(res).toEqual({
        data: [sampleMovement],
        meta: {
          page: 1,
          limit: 20,
          total: 1,
          totalPages: 1,
        },
      });
    });

    it('applies productId, movementType, WIB startDate/endDate boundaries, and pagination', async () => {
      prismaMock.stockMovement.findMany.mockResolvedValue([]);
      prismaMock.stockMovement.count.mockResolvedValue(25);

      const res = await service.findMovements({
        page: 2,
        limit: 10,
        productId: PRODUCT_ID,
        movementType: MovementType.MASUK,
        startDate: '2026-11-21',
        endDate: '2026-11-21',
      });

      expect(prismaMock.stockMovement.findMany).toHaveBeenCalledWith({
        where: {
          productId: PRODUCT_ID,
          movementType: MovementType.MASUK,
          createdAt: {
            gte: new Date('2026-11-20T17:00:00.000Z'),
            lte: new Date('2026-11-21T16:59:59.999Z'),
          },
        },
        include: STOCK_MOVEMENT_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip: 10,
        take: 10,
      });
      expect(res.meta).toEqual({
        page: 2,
        limit: 10,
        total: 25,
        totalPages: 3,
      });
    });

    it('supports startDate-only and endDate-only filters', async () => {
      prismaMock.stockMovement.findMany.mockResolvedValue([]);
      prismaMock.stockMovement.count.mockResolvedValue(0);

      await service.findMovements({ startDate: '2026-11-10' });
      expect(prismaMock.stockMovement.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: {
            createdAt: { gte: new Date('2026-11-09T17:00:00.000Z') },
          },
        }),
      );

      await service.findMovements({ endDate: '2026-11-15' });
      expect(prismaMock.stockMovement.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: {
            createdAt: { lte: new Date('2026-11-15T16:59:59.999Z') },
          },
        }),
      );
    });

    it('throws 400 VALIDATION_ERROR when endDate is before startDate', async () => {
      await expect(
        service.findMovements({
          startDate: '2026-11-22',
          endDate: '2026-11-21',
        }),
      ).rejects.toMatchObject({
        code: ErrorCode.VALIDATION_ERROR,
        status: HttpStatus.BAD_REQUEST,
      });

      expect(prismaMock.stockMovement.findMany).not.toHaveBeenCalled();
      expect(prismaMock.stockMovement.count).not.toHaveBeenCalled();
    });

    it('throws 400 VALIDATION_ERROR when date string is invalid', async () => {
      await expect(
        service.findMovements({ startDate: 'invalid-date' }),
      ).rejects.toMatchObject({
        code: ErrorCode.VALIDATION_ERROR,
        status: HttpStatus.BAD_REQUEST,
      });

      expect(prismaMock.stockMovement.findMany).not.toHaveBeenCalled();
    });
  });

  describe('adjust', () => {
    it('updates stockQuantity and records PENYESUAIAN movement with delta and trimmed notes', async () => {
      txMock.product.findUnique.mockResolvedValue({
        id: PRODUCT_ID,
        stockQuantity: 15,
      });
      txMock.product.update.mockResolvedValue({ id: PRODUCT_ID });
      txMock.stockMovement.create.mockResolvedValue({
        ...sampleMovement,
        movementType: MovementType.PENYESUAIAN,
        quantityChange: -3,
        stockAfter: 12,
        unitCost: null,
        notes: 'Stock opname',
      });

      const res = await service.adjust(
        {
          productId: PRODUCT_ID,
          newQuantity: 12,
          notes: '  Stock opname  ',
        },
        USER_ID,
      );

      expect(prismaMock.$transaction).toHaveBeenCalledWith(
        expect.any(Function),
        { maxWait: 5000, timeout: 10000 },
      );
      expect(txMock.product.update).toHaveBeenCalledWith({
        where: { id: PRODUCT_ID },
        data: { stockQuantity: 12 },
      });
      expect(txMock.stockMovement.create).toHaveBeenCalledWith({
        data: {
          productId: PRODUCT_ID,
          userId: USER_ID,
          movementType: MovementType.PENYESUAIAN,
          quantityChange: -3,
          stockAfter: 12,
          notes: 'Stock opname',
        },
        include: STOCK_MOVEMENT_INCLUDE,
      });
      expect(res.quantityChange).toBe(-3);
      expect(res.stockAfter).toBe(12);
    });

    it('throws 404 NOT_FOUND when product does not exist', async () => {
      txMock.product.findUnique.mockResolvedValue(null);

      await expect(
        service.adjust(
          { productId: PRODUCT_ID, newQuantity: 5, notes: 'Opname' },
          USER_ID,
        ),
      ).rejects.toMatchObject({
        code: ErrorCode.NOT_FOUND,
        status: HttpStatus.NOT_FOUND,
      });

      expect(txMock.product.update).not.toHaveBeenCalled();
      expect(txMock.stockMovement.create).not.toHaveBeenCalled();
    });
  });
});

