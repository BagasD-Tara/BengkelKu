import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../prisma/prisma.service';
import { StockService } from '../stock/stock.service';
import { CreateProductDto } from './dto/create-product.dto';
import { QueryProductDto, StockStatusFilter } from './dto/query-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';

export type ProductStockStatus = 'HABIS' | 'MENIPIS' | 'TERSEDIA';

export const PRODUCT_SELECT = {
  id: true,
  code: true,
  name: true,
  categoryId: true,
  category: { select: { id: true, name: true } },
  brand: true,
  purchasePrice: true,
  sellingPrice: true,
  stockQuantity: true,
  minimumStock: true,
  unit: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} as const;

export function computeStockStatus(
  stockQuantity: number,
  minimumStock: number,
): ProductStockStatus {
  if (stockQuantity <= 0) return 'HABIS';
  if (stockQuantity <= minimumStock) return 'MENIPIS';
  return 'TERSEDIA';
}

@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly stockService: StockService,
  ) {}

  private serializeProduct<
    T extends {
      stockQuantity: number;
      minimumStock: number;
      purchasePrice?: number;
    },
  >(product: T, role: Role) {
    const stockStatus = computeStockStatus(
      product.stockQuantity,
      product.minimumStock,
    );
    if (role === Role.KASIR) {
      const { purchasePrice: _omitted, ...rest } = product;
      return { ...rest, stockStatus };
    }
    return { ...product, stockStatus };
  }

  private normalizeBrand(value?: string | null): string | null {
    if (value === undefined || value === null) {
      return null;
    }
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  async findAll(query: QueryProductDto, role: Role) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.ProductWhereInput = {
      isActive: query.isActive ?? true,
    };

    if (query.categoryId) {
      where.categoryId = query.categoryId;
    }
    if (query.search?.trim()) {
      const search = query.search.trim();
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { code: { contains: search, mode: 'insensitive' } },
      ];
    }

    if (query.stockStatus === StockStatusFilter.OUT) {
      where.stockQuantity = 0;
    } else if (query.stockStatus === StockStatusFilter.LOW) {
      where.AND = [
        { stockQuantity: { gt: 0 } },
        { stockQuantity: { lte: this.prisma.product.fields.minimumStock } },
      ];
    } else if (query.stockStatus === StockStatusFilter.AVAILABLE) {
      where.AND = [
        { stockQuantity: { gt: 0 } },
        { stockQuantity: { gt: this.prisma.product.fields.minimumStock } },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        select: PRODUCT_SELECT,
        orderBy: { name: 'asc' },
        skip,
        take: limit,
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      data: rows.map((row) => this.serializeProduct(row, role)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async findLowStock(query: PaginationQueryDto, role: Role) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.ProductWhereInput = {
      isActive: true,
      stockQuantity: { lte: this.prisma.product.fields.minimumStock },
    };

    const [rows, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        select: PRODUCT_SELECT,
        orderBy: [{ stockQuantity: 'asc' }, { name: 'asc' }],
        skip,
        take: limit,
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      data: rows.map((row) => this.serializeProduct(row, role)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async findOne(id: string, role: Role) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      select: PRODUCT_SELECT,
    });

    if (!product) {
      throw new AppException(
        ErrorCode.NOT_FOUND,
        'Barang tidak ditemukan',
        HttpStatus.NOT_FOUND,
      );
    }

    return this.serializeProduct(product, role);
  }

  async create(dto: CreateProductDto, userId: string, role: Role) {
    const code = dto.code.trim();
    const existingCode = await this.prisma.product.findFirst({
      where: { code: { equals: code, mode: 'insensitive' } },
      select: { id: true },
    });
    if (existingCode) {
      throw new AppException(
        ErrorCode.CODE_ALREADY_EXISTS,
        'Kode barang sudah terdaftar',
        HttpStatus.CONFLICT,
      );
    }

    const category = await this.prisma.category.findUnique({
      where: { id: dto.categoryId },
      select: { id: true },
    });
    if (!category) {
      throw new AppException(
        ErrorCode.NOT_FOUND,
        'Kategori tidak ditemukan',
        HttpStatus.NOT_FOUND,
      );
    }

    try {
      const created = await this.prisma.$transaction(
        async (tx) => {
          const product = await tx.product.create({
            data: {
              code,
              name: dto.name.trim(),
              categoryId: dto.categoryId,
              brand: this.normalizeBrand(dto.brand),
              purchasePrice: dto.purchasePrice,
              sellingPrice: dto.sellingPrice,
              unit: dto.unit.trim(),
              minimumStock: dto.minimumStock ?? 0,
              stockQuantity: 0,
            },
          });

          if (dto.initialStock && dto.initialStock > 0) {
            await this.stockService.recordStockInTx(tx, {
              productId: product.id,
              userId,
              quantity: dto.initialStock,
              unitCost: dto.purchasePrice,
              notes: 'Stok awal',
            });
          }

          return tx.product.findUniqueOrThrow({
            where: { id: product.id },
            select: PRODUCT_SELECT,
          });
        },
        { maxWait: 5000, timeout: 10000 },
      );

      this.logger.log(`Barang baru dibuat: ${created.id} (${created.code})`);
      return this.serializeProduct(created, role);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          throw new AppException(
            ErrorCode.CODE_ALREADY_EXISTS,
            'Kode barang sudah terdaftar',
            HttpStatus.CONFLICT,
          );
        }
        if (error.code === 'P2003') {
          throw new AppException(
            ErrorCode.NOT_FOUND,
            'Kategori tidak ditemukan',
            HttpStatus.NOT_FOUND,
          );
        }
      }
      throw error;
    }
  }

  async update(id: string, dto: UpdateProductDto, role: Role) {
    const existing = await this.prisma.product.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) {
      throw new AppException(
        ErrorCode.NOT_FOUND,
        'Barang tidak ditemukan',
        HttpStatus.NOT_FOUND,
      );
    }

    const data: Prisma.ProductUncheckedUpdateInput = {};

    if (dto.code !== undefined) {
      const code = dto.code.trim();
      const duplicate = await this.prisma.product.findFirst({
        where: {
          id: { not: id },
          code: { equals: code, mode: 'insensitive' },
        },
        select: { id: true },
      });
      if (duplicate) {
        throw new AppException(
          ErrorCode.CODE_ALREADY_EXISTS,
          'Kode barang sudah terdaftar',
          HttpStatus.CONFLICT,
        );
      }
      data.code = code;
    }

    if (dto.categoryId !== undefined) {
      const category = await this.prisma.category.findUnique({
        where: { id: dto.categoryId },
        select: { id: true },
      });
      if (!category) {
        throw new AppException(
          ErrorCode.NOT_FOUND,
          'Kategori tidak ditemukan',
          HttpStatus.NOT_FOUND,
        );
      }
      data.categoryId = dto.categoryId;
    }

    if (dto.name !== undefined) {
      data.name = dto.name.trim();
    }
    if (dto.brand !== undefined) {
      data.brand = this.normalizeBrand(dto.brand);
    }
    if (dto.purchasePrice !== undefined) {
      data.purchasePrice = dto.purchasePrice;
    }
    if (dto.sellingPrice !== undefined) {
      data.sellingPrice = dto.sellingPrice;
    }
    if (dto.unit !== undefined) {
      data.unit = dto.unit.trim();
    }
    if (dto.minimumStock !== undefined) {
      data.minimumStock = dto.minimumStock;
    }
    if (dto.isActive !== undefined) {
      data.isActive = dto.isActive;
    }

    try {
      const updated = await this.prisma.product.update({
        where: { id },
        data,
        select: PRODUCT_SELECT,
      });

      if (dto.isActive !== undefined) {
        this.logger.log(
          `Status barang ${id} (${updated.code}) diubah menjadi isActive=${dto.isActive}`,
        );
      }

      return this.serializeProduct(updated, role);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          throw new AppException(
            ErrorCode.CODE_ALREADY_EXISTS,
            'Kode barang sudah terdaftar',
            HttpStatus.CONFLICT,
          );
        }
        if (error.code === 'P2025') {
          throw new AppException(
            ErrorCode.NOT_FOUND,
            'Barang tidak ditemukan',
            HttpStatus.NOT_FOUND,
          );
        }
        if (error.code === 'P2003') {
          throw new AppException(
            ErrorCode.NOT_FOUND,
            'Kategori tidak ditemukan',
            HttpStatus.NOT_FOUND,
          );
        }
      }
      throw error;
    }
  }
}
