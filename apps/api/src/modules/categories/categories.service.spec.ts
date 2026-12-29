import { HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../prisma/prisma.service';
import { CATEGORY_SELECT, CategoriesService } from './categories.service';

describe('CategoriesService', () => {
  let service: CategoriesService;
  let prismaMock: {
    category: {
      findMany: jest.Mock;
      findFirst: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
    product: {
      count: jest.Mock;
    };
  };

  beforeEach(() => {
    prismaMock = {
      category: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      product: {
        count: jest.fn(),
      },
    };
    service = new CategoriesService(prismaMock as unknown as PrismaService);
  });

  describe('findAll', () => {
    it('returns categories ordered alphabetically with CATEGORY_SELECT', async () => {
      const categories = [
        { id: 'cat-1', name: 'Ban', description: null },
        { id: 'cat-2', name: 'Oli', description: 'Pelumas mesin' },
      ];
      prismaMock.category.findMany.mockResolvedValue(categories);

      const result = await service.findAll();

      expect(prismaMock.category.findMany).toHaveBeenCalledWith({
        orderBy: { name: 'asc' },
        select: CATEGORY_SELECT,
      });
      expect(result).toEqual(categories);
    });
  });

  describe('create', () => {
    it('trims name and description and creates category', async () => {
      prismaMock.category.findFirst.mockResolvedValue(null);
      prismaMock.category.create.mockResolvedValue({
        id: 'cat-new',
        name: 'Oli & Pelumas',
        description: 'Pelumas mesin motor',
      });

      const result = await service.create({
        name: '  Oli & Pelumas  ',
        description: '  Pelumas mesin motor  ',
      });

      expect(prismaMock.category.findFirst).toHaveBeenCalledWith({
        where: { name: { equals: 'Oli & Pelumas', mode: 'insensitive' } },
        select: { id: true },
      });
      expect(prismaMock.category.create).toHaveBeenCalledWith({
        data: {
          name: 'Oli & Pelumas',
          description: 'Pelumas mesin motor',
        },
        select: CATEGORY_SELECT,
      });
      expect(result).toEqual({
        id: 'cat-new',
        name: 'Oli & Pelumas',
        description: 'Pelumas mesin motor',
      });
    });

    it('normalizes empty or whitespace description to null', async () => {
      prismaMock.category.findFirst.mockResolvedValue(null);
      prismaMock.category.create.mockResolvedValue({
        id: 'cat-new',
        name: 'Filter',
        description: null,
      });

      await service.create({
        name: 'Filter',
        description: '   ',
      });

      expect(prismaMock.category.create).toHaveBeenCalledWith({
        data: {
          name: 'Filter',
          description: null,
        },
        select: CATEGORY_SELECT,
      });
    });

    it('rejects duplicate name (case-insensitive) with 409 CATEGORY_NAME_EXISTS', async () => {
      prismaMock.category.findFirst.mockResolvedValue({ id: 'cat-existing' });

      await expect(service.create({ name: 'oli' })).rejects.toMatchObject({
        code: ErrorCode.CATEGORY_NAME_EXISTS,
        status: HttpStatus.CONFLICT,
      });
      expect(prismaMock.category.create).not.toHaveBeenCalled();
    });

    it('maps concurrent Prisma P2002 to 409 CATEGORY_NAME_EXISTS', async () => {
      prismaMock.category.findFirst.mockResolvedValue(null);
      prismaMock.category.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint', {
          code: 'P2002',
          clientVersion: '6.0.0',
          meta: { target: ['name'] },
        }),
      );

      await expect(service.create({ name: 'Oli' })).rejects.toMatchObject({
        code: ErrorCode.CATEGORY_NAME_EXISTS,
        status: HttpStatus.CONFLICT,
      });
    });
  });

  describe('update', () => {
    it('rejects missing category with 404 NOT_FOUND', async () => {
      prismaMock.category.findUnique.mockResolvedValue(null);

      await expect(
        service.update('cat-missing', { name: 'Baru' }),
      ).rejects.toMatchObject({
        code: ErrorCode.NOT_FOUND,
        status: HttpStatus.NOT_FOUND,
      });
      expect(prismaMock.category.update).not.toHaveBeenCalled();
    });

    it('rejects duplicate name owned by another category with 409 CATEGORY_NAME_EXISTS', async () => {
      prismaMock.category.findUnique.mockResolvedValue({ id: 'cat-1' });
      prismaMock.category.findFirst.mockResolvedValue({ id: 'cat-2' });

      await expect(
        service.update('cat-1', { name: 'Ban' }),
      ).rejects.toMatchObject({
        code: ErrorCode.CATEGORY_NAME_EXISTS,
        status: HttpStatus.CONFLICT,
      });
      expect(prismaMock.category.update).not.toHaveBeenCalled();
    });

    it('updates trimmed name and clears blank description to null', async () => {
      prismaMock.category.findUnique.mockResolvedValue({ id: 'cat-1' });
      prismaMock.category.findFirst.mockResolvedValue(null);
      prismaMock.category.update.mockResolvedValue({
        id: 'cat-1',
        name: 'Oli Mesin',
        description: null,
      });

      const result = await service.update('cat-1', {
        name: '  Oli Mesin  ',
        description: '  ',
      });

      expect(prismaMock.category.findFirst).toHaveBeenCalledWith({
        where: {
          id: { not: 'cat-1' },
          name: { equals: 'Oli Mesin', mode: 'insensitive' },
        },
        select: { id: true },
      });
      expect(prismaMock.category.update).toHaveBeenCalledWith({
        where: { id: 'cat-1' },
        data: {
          name: 'Oli Mesin',
          description: null,
        },
        select: CATEGORY_SELECT,
      });
      expect(result).toEqual({
        id: 'cat-1',
        name: 'Oli Mesin',
        description: null,
      });
    });

    it('maps concurrent Prisma P2002 on update to 409 CATEGORY_NAME_EXISTS', async () => {
      prismaMock.category.findUnique.mockResolvedValue({ id: 'cat-1' });
      prismaMock.category.findFirst.mockResolvedValue(null);
      prismaMock.category.update.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint', {
          code: 'P2002',
          clientVersion: '6.0.0',
          meta: { target: ['name'] },
        }),
      );

      await expect(
        service.update('cat-1', { name: 'Ban' }),
      ).rejects.toMatchObject({
        code: ErrorCode.CATEGORY_NAME_EXISTS,
        status: HttpStatus.CONFLICT,
      });
    });
  });

  describe('remove', () => {
    it('rejects missing category with 404 NOT_FOUND', async () => {
      prismaMock.category.findUnique.mockResolvedValue(null);

      await expect(service.remove('cat-missing')).rejects.toMatchObject({
        code: ErrorCode.NOT_FOUND,
        status: HttpStatus.NOT_FOUND,
      });
      expect(prismaMock.product.count).not.toHaveBeenCalled();
      expect(prismaMock.category.delete).not.toHaveBeenCalled();
    });

    it('rejects deleting category still referenced by products (active or inactive) with 409 CATEGORY_IN_USE', async () => {
      prismaMock.category.findUnique.mockResolvedValue({ id: 'cat-1' });
      prismaMock.product.count.mockResolvedValue(2);

      await expect(service.remove('cat-1')).rejects.toMatchObject({
        code: ErrorCode.CATEGORY_IN_USE,
        status: HttpStatus.CONFLICT,
      });
      expect(prismaMock.product.count).toHaveBeenCalledWith({
        where: { categoryId: 'cat-1' },
      });
      expect(prismaMock.category.delete).not.toHaveBeenCalled();
    });

    it('maps concurrent FK violation P2003 on delete to 409 CATEGORY_IN_USE', async () => {
      prismaMock.category.findUnique.mockResolvedValue({ id: 'cat-1' });
      prismaMock.product.count.mockResolvedValue(0);
      prismaMock.category.delete.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('FK constraint', {
          code: 'P2003',
          clientVersion: '6.0.0',
        }),
      );

      await expect(service.remove('cat-1')).rejects.toMatchObject({
        code: ErrorCode.CATEGORY_IN_USE,
        status: HttpStatus.CONFLICT,
      });
    });

    it('deletes category when no products reference it', async () => {
      prismaMock.category.findUnique.mockResolvedValue({ id: 'cat-1' });
      prismaMock.product.count.mockResolvedValue(0);
      prismaMock.category.delete.mockResolvedValue({ id: 'cat-1' });

      const res = await service.remove('cat-1');
      expect(res).toEqual({ id: 'cat-1', deleted: true });
      expect(prismaMock.category.delete).toHaveBeenCalledWith({
        where: { id: 'cat-1' },
      });
    });
  });
});
