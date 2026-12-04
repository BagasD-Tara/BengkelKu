import { HttpStatus } from '@nestjs/common';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../prisma/prisma.service';
import { USER_SELECT, UsersService } from './users.service';

describe('UsersService', () => {
  let service: UsersService;
  let prismaMock: {
    user: {
      findMany: jest.Mock;
      count: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
  };

  beforeEach(() => {
    prismaMock = {
      user: {
        findMany: jest.fn(),
        count: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
    };
    service = new UsersService(prismaMock as unknown as PrismaService);
  });

  describe('findAll', () => {
    it('returns paginated list with safe fields and applies search + isActive filters', async () => {
      const users = [
        {
          id: 'u-1',
          name: 'Budi Santoso',
          email: 'budi@bengkelku.id',
          role: Role.KASIR,
          isActive: false,
          createdAt: new Date('2026-11-21T03:20:00.000Z'),
        },
      ];
      prismaMock.user.findMany.mockResolvedValue(users);
      prismaMock.user.count.mockResolvedValue(3);

      const result = await service.findAll({
        page: 2,
        limit: 2,
        search: '  budi ',
        isActive: false,
      });

      expect(prismaMock.user.findMany).toHaveBeenCalledWith({
        where: {
          isActive: false,
          OR: [
            { name: { contains: 'budi', mode: 'insensitive' } },
            { email: { contains: 'budi', mode: 'insensitive' } },
          ],
        },
        select: USER_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: 2,
        take: 2,
      });
      expect(prismaMock.user.count).toHaveBeenCalledWith({
        where: {
          isActive: false,
          OR: [
            { name: { contains: 'budi', mode: 'insensitive' } },
            { email: { contains: 'budi', mode: 'insensitive' } },
          ],
        },
      });
      expect(result).toEqual({
        data: users,
        meta: {
          page: 2,
          limit: 2,
          total: 3,
          totalPages: 2,
        },
      });
    });

    it('uses default page=1, limit=20 and totalPages=1 when empty', async () => {
      prismaMock.user.findMany.mockResolvedValue([]);
      prismaMock.user.count.mockResolvedValue(0);

      const result = await service.findAll({});

      expect(prismaMock.user.findMany).toHaveBeenCalledWith({
        where: {},
        select: USER_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: 0,
        take: 20,
      });
      expect(result.meta).toEqual({
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 1,
      });
    });
  });

  describe('create', () => {
    it('creates KASIR account with normalized email, trimmed name, and bcrypt password hash', async () => {
      const createdAt = new Date('2026-11-21T03:20:00.000Z');
      prismaMock.user.findUnique.mockResolvedValue(null);
      prismaMock.user.create.mockImplementation(async ({ data }) => ({
        id: 'u-new',
        name: data.name,
        email: data.email,
        role: data.role,
        isActive: true,
        createdAt,
      }));

      const created = await service.create({
        name: '  Budi Santoso  ',
        email: '  BUDI@BengkelKu.id ',
        password: 'Password123',
      });

      expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'budi@bengkelku.id' },
        select: { id: true },
      });

      const createArg = prismaMock.user.create.mock.calls[0][0];
      expect(createArg.data.name).toBe('Budi Santoso');
      expect(createArg.data.email).toBe('budi@bengkelku.id');
      expect(createArg.data.role).toBe(Role.KASIR);
      expect(createArg.data.passwordHash).not.toBe('Password123');
      await expect(
        bcrypt.compare('Password123', createArg.data.passwordHash),
      ).resolves.toBe(true);
      expect(createArg.select).toEqual(USER_SELECT);

      expect(created).toEqual({
        id: 'u-new',
        name: 'Budi Santoso',
        email: 'budi@bengkelku.id',
        role: Role.KASIR,
        isActive: true,
        createdAt,
      });
      expect(created).not.toHaveProperty('passwordHash');
    });

    it('rejects duplicate email with 409 EMAIL_ALREADY_EXISTS', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ id: 'u-existing' });

      await expect(
        service.create({
          name: 'Budi',
          email: 'budi@bengkelku.id',
          password: 'Password123',
        }),
      ).rejects.toMatchObject({
        code: ErrorCode.EMAIL_ALREADY_EXISTS,
        status: HttpStatus.CONFLICT,
      });

      expect(prismaMock.user.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('prevents owner from deactivating themselves with 403 FORBIDDEN', async () => {
      await expect(
        service.update('owner-1', { isActive: false }, 'owner-1'),
      ).rejects.toMatchObject({
        code: ErrorCode.FORBIDDEN,
        status: HttpStatus.FORBIDDEN,
      });

      expect(prismaMock.user.findUnique).not.toHaveBeenCalled();
      expect(prismaMock.user.update).not.toHaveBeenCalled();
    });

    it('allows owner to update their own name without deactivating', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ id: 'owner-1' });
      prismaMock.user.update.mockResolvedValue({
        id: 'owner-1',
        name: 'Owner Baru',
        email: 'owner@bengkelku.id',
        role: Role.OWNER,
        isActive: true,
        createdAt: new Date(),
      });

      const updated = await service.update(
        'owner-1',
        { name: '  Owner Baru  ' },
        'owner-1',
      );

      expect(prismaMock.user.update).toHaveBeenCalledWith({
        where: { id: 'owner-1' },
        data: { name: 'Owner Baru' },
        select: USER_SELECT,
      });
      expect(updated.name).toBe('Owner Baru');
    });

    it('rejects missing user with 404 NOT_FOUND', async () => {
      prismaMock.user.findUnique.mockResolvedValue(null);

      await expect(
        service.update('u-missing', { isActive: false }, 'owner-1'),
      ).rejects.toMatchObject({
        code: ErrorCode.NOT_FOUND,
        status: HttpStatus.NOT_FOUND,
      });

      expect(prismaMock.user.update).not.toHaveBeenCalled();
    });

    it('updates name, hashes new password, and toggles isActive', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ id: 'kasir-1' });
      prismaMock.user.update.mockResolvedValue({
        id: 'kasir-1',
        name: 'Kasir Updated',
        email: 'kasir@bengkelku.id',
        role: Role.KASIR,
        isActive: false,
        createdAt: new Date(),
      });

      const updated = await service.update(
        'kasir-1',
        {
          name: '  Kasir Updated  ',
          password: 'NewPassword123',
          isActive: false,
        },
        'owner-1',
      );

      const updateArg = prismaMock.user.update.mock.calls[0][0];
      expect(updateArg.where).toEqual({ id: 'kasir-1' });
      expect(updateArg.data.name).toBe('Kasir Updated');
      expect(updateArg.data.isActive).toBe(false);
      await expect(
        bcrypt.compare('NewPassword123', updateArg.data.passwordHash),
      ).resolves.toBe(true);
      expect(updateArg.select).toEqual(USER_SELECT);
      expect(updated.isActive).toBe(false);
    });
  });
});

