import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

export const CATEGORY_SELECT = {
  id: true,
  name: true,
  description: true,
} as const;

@Injectable()
export class CategoriesService {
  private readonly logger = new Logger(CategoriesService.name);

  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    return this.prisma.category.findMany({
      orderBy: { name: 'asc' },
      select: CATEGORY_SELECT,
    });
  }

  async create(dto: CreateCategoryDto) {
    const name = dto.name.trim();
    const existing = await this.prisma.category.findFirst({
      where: { name: { equals: name, mode: 'insensitive' } },
      select: { id: true },
    });

    if (existing) {
      throw new AppException(
        ErrorCode.CATEGORY_NAME_EXISTS,
        'Nama kategori sudah terdaftar',
        HttpStatus.CONFLICT,
      );
    }

    try {
      const created = await this.prisma.category.create({
        data: {
          name,
          description: this.normalizeDescription(dto.description),
        },
        select: CATEGORY_SELECT,
      });

      this.logger.log(`Kategori baru dibuat: ${created.id} (${created.name})`);
      return created;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new AppException(
          ErrorCode.CATEGORY_NAME_EXISTS,
          'Nama kategori sudah terdaftar',
          HttpStatus.CONFLICT,
        );
      }
      throw error;
    }
  }

  async update(id: string, dto: UpdateCategoryDto) {
    const existing = await this.prisma.category.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) {
      throw new AppException(
        ErrorCode.NOT_FOUND,
        'Kategori tidak ditemukan',
        HttpStatus.NOT_FOUND,
      );
    }

    const data: Prisma.CategoryUpdateInput = {};

    if (dto.name !== undefined) {
      const name = dto.name.trim();
      const duplicate = await this.prisma.category.findFirst({
        where: {
          id: { not: id },
          name: { equals: name, mode: 'insensitive' },
        },
        select: { id: true },
      });
      if (duplicate) {
        throw new AppException(
          ErrorCode.CATEGORY_NAME_EXISTS,
          'Nama kategori sudah terdaftar',
          HttpStatus.CONFLICT,
        );
      }
      data.name = name;
    }

    if (dto.description !== undefined) {
      data.description = this.normalizeDescription(dto.description);
    }

    try {
      return await this.prisma.category.update({
        where: { id },
        data,
        select: CATEGORY_SELECT,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          throw new AppException(
            ErrorCode.CATEGORY_NAME_EXISTS,
            'Nama kategori sudah terdaftar',
            HttpStatus.CONFLICT,
          );
        }
        if (error.code === 'P2025') {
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

  async remove(id: string) {
    const existing = await this.prisma.category.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) {
      throw new AppException(
        ErrorCode.NOT_FOUND,
        'Kategori tidak ditemukan',
        HttpStatus.NOT_FOUND,
      );
    }

    const productCount = await this.prisma.product.count({
      where: { categoryId: id },
    });

    if (productCount > 0) {
      throw new AppException(
        ErrorCode.CATEGORY_IN_USE,
        'Kategori tidak dapat dihapus karena masih digunakan oleh barang',
        HttpStatus.CONFLICT,
      );
    }

    try {
      await this.prisma.category.delete({ where: { id } });
      this.logger.log(`Kategori dihapus: ${id}`);
      return { id, deleted: true };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2003') {
          throw new AppException(
            ErrorCode.CATEGORY_IN_USE,
            'Kategori tidak dapat dihapus karena masih digunakan oleh barang',
            HttpStatus.CONFLICT,
          );
        }
        if (error.code === 'P2025') {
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

  private normalizeDescription(value?: string | null): string | null {
    if (value === undefined || value === null) {
      return null;
    }
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
}
