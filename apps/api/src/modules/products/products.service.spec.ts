import { HttpStatus } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../prisma/prisma.service';
import { StockService } from '../stock/stock.service';
import { StockStatusFilter } from './dto/query-product.dto';
import {
  computeStockStatus,
  PRODUCT_SELECT,
  ProductsService,
} from './products.service';

const MINIMUM_STOCK_FIELD_REF = { name: 'minimumStock' };

const sampleProduct = {
  id: '77777777-7777-4777-8777-777777777777',
  code: 'OLI-001',
  name: 'Oli Mesin 1L',
  categoryId: '33333333-3333-4333-8333-333333333333',
  category: { id: '33333333-3333-4333-8333-333333333333', name: 'Oli' },
  brand: 'Yamalube',
  purchasePrice: 35000,
  sellingPrice: 45000,
  stockQuantity: 10,
  minimumStock: 3,
  unit: 'botol',
  isActive: true,
  createdAt: new Date('2026-11-21T03:00:00.000Z'),
  updatedAt: new Date('2026-11-21T03:00:00.000Z'),
};

describe('ProductsService', () => {
  let service: ProductsService;
  let txMock: {
    product: {
      create: jest.Mock;
      findUniqueOrThrow: jest.Mock;
    };
  };
  let prismaMock: {
    product: {
      fields: { minimumStock: typeof MINIMUM_STOCK_FIELD_REF };
      findMany: jest.Mock;
      count: jest.Mock;
      findUnique: jest.Mock;
      findFirst: jest.Mock;
      update: jest.Mock;
    };
    category: {
      findUnique: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let stockServiceMock: { recordStockInTx: jest.Mock };

  beforeEach(() => {
    txMock = {
      product: {
        create: jest.fn(),
        findUniqueOrThrow: jest.fn(),
      },
    };
    prismaMock = {
      product: {
        fields: { minimumStock: MINIMUM_STOCK_FIELD_REF },
        findMany: jest.fn(),
        count: jest.fn(),
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      category: {
        findUnique: jest.fn(),
      },
      $transaction: jest.fn((cb: (tx: typeof txMock) => Promise<unknown>) =>
        cb(txMock),
      ),
    };
    stockServiceMock = {
      recordStockInTx: jest.fn(),
    };
    service = new ProductsService(
      prismaMock as unknown as PrismaService,
      stockServiceMock as unknown as StockService,
    );
  });

  describe('computeStockStatus', () => {
    it('maps stock status accurately including edge case minimumStock=0', () => {
      expect(computeStockStatus(0, 5)).toBe('HABIS');
      expect(computeStockStatus(0, 0)).toBe('HABIS');
      expect(computeStockStatus(5, 5)).toBe('MENIPIS');
      expect(computeStockStatus(3, 5)).toBe('MENIPIS');
      expect(computeStockStatus(6, 5)).toBe('TERSEDIA');
      expect(computeStockStatus(1, 0)).toBe('TERSEDIA');
    });
  });

  describe('findAll', () => {
    it('defaults to isActive=true, page=1, limit=20 and omits purchasePrice for KASIR', async () => {
      prismaMock.product.findMany.mockResolvedValue([sampleProduct]);
      prismaMock.product.count.mockResolvedValue(1);

      const res = await service.findAll({}, Role.KASIR);

      expect(prismaMock.product.findMany).toHaveBeenCalledWith({
        where: { isActive: true },
        select: PRODUCT_SELECT,
        orderBy: { name: 'asc' },
        skip: 0,
        take: 20,
      });
      expect(res.meta).toEqual({
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      });
      expect(res.data[0]).not.toHaveProperty('purchasePrice');
      expect(res.data[0].stockStatus).toBe('TERSEDIA');
    });

    it('applies search, categoryId, isActive=false, stockStatus=LOW, and pagination', async () => {
      prismaMock.product.findMany.mockResolvedValue([]);
      prismaMock.product.count.mockResolvedValue(25);

      const res = await service.findAll(
        {
          page: 2,
          limit: 10,
          search: '  oli  ',
          categoryId: sampleProduct.categoryId,
          isActive: false,
          stockStatus: StockStatusFilter.LOW,
        },
        Role.OWNER,
      );

      expect(prismaMock.product.findMany).toHaveBeenCalledWith({
        where: {
          isActive: false,
          categoryId: sampleProduct.categoryId,
          OR: [
            { name: { contains: 'oli', mode: 'insensitive' } },
            { code: { contains: 'oli', mode: 'insensitive' } },
          ],
          AND: [
            { stockQuantity: { gt: 0 } },
            { stockQuantity: { lte: MINIMUM_STOCK_FIELD_REF } },
          ],
        },
        select: PRODUCT_SELECT,
        orderBy: { name: 'asc' },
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

    it('builds OUT and AVAILABLE stockStatus filters properly', async () => {
      prismaMock.product.findMany.mockResolvedValue([]);
      prismaMock.product.count.mockResolvedValue(0);

      await service.findAll({ stockStatus: StockStatusFilter.OUT }, Role.OWNER);
      expect(prismaMock.product.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: { isActive: true, stockQuantity: 0 },
        }),
      );

      await service.findAll(
        { stockStatus: StockStatusFilter.AVAILABLE },
        Role.OWNER,
      );
      expect(prismaMock.product.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: {
            isActive: true,
            AND: [
              { stockQuantity: { gt: 0 } },
              { stockQuantity: { gt: MINIMUM_STOCK_FIELD_REF } },
            ],
          },
        }),
      );
    });
  });

  describe('findLowStock', () => {
    it('queries active products with stockQuantity <= minimumStock ordered by stockQuantity asc', async () => {
      const lowItem = { ...sampleProduct, stockQuantity: 2, minimumStock: 5 };
      prismaMock.product.findMany.mockResolvedValue([lowItem]);
      prismaMock.product.count.mockResolvedValue(1);

      const res = await service.findLowStock({ page: 1, limit: 10 }, Role.KASIR);

      expect(prismaMock.product.findMany).toHaveBeenCalledWith({
        where: {
          isActive: true,
          stockQuantity: { lte: MINIMUM_STOCK_FIELD_REF },
        },
        select: PRODUCT_SELECT,
        orderBy: [{ stockQuantity: 'asc' }, { name: 'asc' }],
        skip: 0,
        take: 10,
      });
      expect(res.data).toHaveLength(1);
      expect(res.data[0].stockStatus).toBe('MENIPIS');
      expect(res.data[0]).not.toHaveProperty('purchasePrice');
    });
  });

  describe('findOne', () => {
    it('omits purchasePrice for KASIR and keeps it for OWNER', async () => {
      prismaMock.product.findUnique.mockResolvedValue(sampleProduct);

      const kasirView = await service.findOne(sampleProduct.id, Role.KASIR);
      expect(kasirView).not.toHaveProperty('purchasePrice');
      expect(kasirView.stockStatus).toBe('TERSEDIA');

      const ownerView = await service.findOne(sampleProduct.id, Role.OWNER);
      expect(ownerView).toHaveProperty('purchasePrice', 35000);
    });

    it('throws 404 NOT_FOUND when product does not exist', async () => {
      prismaMock.product.findUnique.mockResolvedValue(null);

      await expect(
        service.findOne('missing-id', Role.OWNER),
      ).rejects.toMatchObject({
        code: ErrorCode.NOT_FOUND,
        status: HttpStatus.NOT_FOUND,
      });
    });
  });

  describe('create', () => {
    it('creates product with trimmed fields, default minimumStock=0, and records initialStock via StockService', async () => {
      prismaMock.product.findFirst.mockResolvedValue(null);
      prismaMock.category.findUnique.mockResolvedValue({
        id: sampleProduct.categoryId,
      });
      txMock.product.create.mockResolvedValue({ id: sampleProduct.id });
      txMock.product.findUniqueOrThrow.mockResolvedValue({
        ...sampleProduct,
        brand: null,
        minimumStock: 0,
        stockQuantity: 10,
      });

      const res = await service.create(
        {
          code: '  OLI-001  ',
          name: '  Oli Mesin 1L  ',
          categoryId: sampleProduct.categoryId,
          brand: '   ',
          purchasePrice: 35000,
          sellingPrice: 45000,
          unit: '  botol  ',
          initialStock: 10,
        },
        'owner-1',
        Role.OWNER,
      );

      expect(txMock.product.create).toHaveBeenCalledWith({
        data: {
          code: 'OLI-001',
          name: 'Oli Mesin 1L',
          categoryId: sampleProduct.categoryId,
          brand: null,
          purchasePrice: 35000,
          sellingPrice: 45000,
          unit: 'botol',
          minimumStock: 0,
          stockQuantity: 0,
        },
      });
      expect(stockServiceMock.recordStockInTx).toHaveBeenCalledWith(txMock, {
        productId: sampleProduct.id,
        userId: 'owner-1',
        quantity: 10,
        unitCost: 35000,
        notes: 'Stok awal',
      });
      expect(res.stockStatus).toBe('TERSEDIA');
      expect(res).toHaveProperty('purchasePrice', 35000);
    });

    it('skips recordStockInTx when initialStock is omitted or 0', async () => {
      prismaMock.product.findFirst.mockResolvedValue(null);
      prismaMock.category.findUnique.mockResolvedValue({
        id: sampleProduct.categoryId,
      });
      txMock.product.create.mockResolvedValue({ id: sampleProduct.id });
      txMock.product.findUniqueOrThrow.mockResolvedValue({
        ...sampleProduct,
        stockQuantity: 0,
      });

      const res = await service.create(
        {
          code: 'OLI-002',
          name: 'Oli Gardan',
          categoryId: sampleProduct.categoryId,
          purchasePrice: 15000,
          sellingPrice: 22000,
          unit: 'botol',
          initialStock: 0,
        },
        'owner-1',
        Role.OWNER,
      );

      expect(stockServiceMock.recordStockInTx).not.toHaveBeenCalled();
      expect(res.stockStatus).toBe('HABIS');
    });

    it('rejects duplicate code (case-insensitive) with 409 CODE_ALREADY_EXISTS', async () => {
      prismaMock.product.findFirst.mockResolvedValue({ id: 'existing-id' });

      await expect(
        service.create(
          {
            code: 'oli-001',
            name: 'Duplikat',
            categoryId: sampleProduct.categoryId,
            purchasePrice: 10000,
            sellingPrice: 15000,
            unit: 'pcs',
          },
          'owner-1',
          Role.OWNER,
        ),
      ).rejects.toMatchObject({
        code: ErrorCode.CODE_ALREADY_EXISTS,
        status: HttpStatus.CONFLICT,
      });
      expect(prismaMock.$transaction).not.toHaveBeenCalled();
    });

    it('rejects missing category with 404 NOT_FOUND', async () => {
      prismaMock.product.findFirst.mockResolvedValue(null);
      prismaMock.category.findUnique.mockResolvedValue(null);

      await expect(
        service.create(
          {
            code: 'OLI-NEW',
            name: 'Oli Baru',
            categoryId: 'missing-cat',
            purchasePrice: 10000,
            sellingPrice: 15000,
            unit: 'botol',
          },
          'owner-1',
          Role.OWNER,
        ),
      ).rejects.toMatchObject({
        code: ErrorCode.NOT_FOUND,
        status: HttpStatus.NOT_FOUND,
      });
    });

    it('maps concurrent Prisma P2002 on create to 409 CODE_ALREADY_EXISTS', async () => {
      prismaMock.product.findFirst.mockResolvedValue(null);
      prismaMock.category.findUnique.mockResolvedValue({
        id: sampleProduct.categoryId,
      });
      txMock.product.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint', {
          code: 'P2002',
          clientVersion: '6.0.0',
          meta: { target: ['code'] },
        }),
      );

      await expect(
        service.create(
          {
            code: 'OLI-RACE',
            name: 'Oli Race',
            categoryId: sampleProduct.categoryId,
            purchasePrice: 10000,
            sellingPrice: 15000,
            unit: 'botol',
          },
          'owner-1',
          Role.OWNER,
        ),
      ).rejects.toMatchObject({
        code: ErrorCode.CODE_ALREADY_EXISTS,
        status: HttpStatus.CONFLICT,
      });
    });
  });

  describe('update', () => {
    it('throws 404 NOT_FOUND when product does not exist', async () => {
      prismaMock.product.findUnique.mockResolvedValue(null);

      await expect(
        service.update('missing-id', { name: 'Baru' }, Role.OWNER),
      ).rejects.toMatchObject({
        code: ErrorCode.NOT_FOUND,
        status: HttpStatus.NOT_FOUND,
      });
      expect(prismaMock.product.update).not.toHaveBeenCalled();
    });

    it('rejects code owned by another product with 409 CODE_ALREADY_EXISTS', async () => {
      prismaMock.product.findUnique.mockResolvedValue({ id: sampleProduct.id });
      prismaMock.product.findFirst.mockResolvedValue({ id: 'other-product' });

      await expect(
        service.update(sampleProduct.id, { code: 'OLI-OTHER' }, Role.OWNER),
      ).rejects.toMatchObject({
        code: ErrorCode.CODE_ALREADY_EXISTS,
        status: HttpStatus.CONFLICT,
      });
      expect(prismaMock.product.update).not.toHaveBeenCalled();
    });

    it('rejects non-existent categoryId with 404 NOT_FOUND', async () => {
      prismaMock.product.findUnique.mockResolvedValue({ id: sampleProduct.id });
      prismaMock.category.findUnique.mockResolvedValue(null);

      await expect(
        service.update(
          sampleProduct.id,
          { categoryId: 'missing-cat' },
          Role.OWNER,
        ),
      ).rejects.toMatchObject({
        code: ErrorCode.NOT_FOUND,
        status: HttpStatus.NOT_FOUND,
      });
      expect(prismaMock.product.update).not.toHaveBeenCalled();
    });

    it('updates only provided fields (e.g. deactivation) without overwriting minimumStock', async () => {
      prismaMock.product.findUnique.mockResolvedValue({ id: sampleProduct.id });
      prismaMock.product.update.mockResolvedValue({
        ...sampleProduct,
        isActive: false,
      });

      const res = await service.update(
        sampleProduct.id,
        { isActive: false },
        Role.OWNER,
      );

      expect(prismaMock.product.update).toHaveBeenCalledWith({
        where: { id: sampleProduct.id },
        data: { isActive: false },
        select: PRODUCT_SELECT,
      });
      expect(res.isActive).toBe(false);
    });

    it('normalizes whitespace brand to null and maps concurrent P2002 to 409', async () => {
      prismaMock.product.findUnique.mockResolvedValue({ id: sampleProduct.id });
      prismaMock.product.findFirst.mockResolvedValue(null);
      prismaMock.product.update.mockResolvedValue({
        ...sampleProduct,
        code: 'OLI-NEW',
        brand: null,
      });

      await service.update(
        sampleProduct.id,
        { code: '  OLI-NEW  ', brand: '   ' },
        Role.OWNER,
      );

      expect(prismaMock.product.update).toHaveBeenCalledWith({
        where: { id: sampleProduct.id },
        data: { code: 'OLI-NEW', brand: null },
        select: PRODUCT_SELECT,
      });

      prismaMock.product.update.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('Unique constraint', {
          code: 'P2002',
          clientVersion: '6.0.0',
          meta: { target: ['code'] },
        }),
      );

      await expect(
        service.update(sampleProduct.id, { code: 'OLI-RACE' }, Role.OWNER),
      ).rejects.toMatchObject({
        code: ErrorCode.CODE_ALREADY_EXISTS,
        status: HttpStatus.CONFLICT,
      });
    });
  });
});
