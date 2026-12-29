import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CancelTransactionDto } from './dto/cancel-transaction.dto';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { QueryTransactionDto } from './dto/query-transaction.dto';
import { TransactionsService } from './transactions.service';

const TRANSACTION_EXAMPLE = {
  id: 'dddd1111-1111-4111-8111-111111111111',
  transactionNumber: 'TRX-20261201-000012',
  transactionDate: '2026-12-01T03:15:00.000Z',
  status: 'SELESAI',
  subtotal: 85000,
  discount: 5000,
  totalAmount: 80000,
  paymentMethod: 'TUNAI',
  cancelReason: null,
  cancelledBy: null,
  cancelledAt: null,
  items: [
    {
      id: 'eeee1111-1111-4111-8111-111111111111',
      productId: '55555555-5555-4555-8555-555555555555',
      itemName: 'Oli Mesin 1L',
      quantity: 2,
      unitPrice: 42500,
      subtotal: 85000,
    },
  ],
  createdBy: {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Budi Kasir',
  },
};

const CANCELLED_TRANSACTION_EXAMPLE = {
  ...TRANSACTION_EXAMPLE,
  status: 'DIBATALKAN',
  cancelReason: 'Pelanggan salah memilih barang',
  cancelledBy: {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Owner Bengkel',
  },
  cancelledAt: '2026-12-01T04:00:00.000Z',
};

@ApiTags('Transactions')
@ApiBearerAuth()
@Controller('transactions')
export class TransactionsController {
  constructor(private readonly transactionsService: TransactionsService) {}

  @Roles(Role.OWNER, Role.KASIR)
  @Post()
  @ApiOperation({
    summary:
      'Buat transaksi penjualan baru (validasi stok, hitung subtotal/diskon/total, simpan atomik & idempotent)',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'UUID unik per percobaan checkout (dipakai ulang saat retry)',
  })
  @ApiCreatedResponse({
    description:
      'Transaksi berhasil disimpan secara atomik (transaksi, rincian, pengurangan stok, dan catatan stok JUAL)',
    schema: {
      example: {
        data: TRANSACTION_EXAMPLE,
      },
    },
  })
  @ApiOkResponse({
    description:
      'Replay idempotent: mengembalikan transaksi yang sudah ada dengan header Idempotent-Replayed: true',
    headers: {
      'Idempotent-Replayed': {
        description: 'Bernilai "true" jika respons merupakan replay idempotent',
        schema: { type: 'string', example: 'true' },
      },
    },
    schema: {
      example: {
        data: TRANSACTION_EXAMPLE,
      },
    },
  })
  @ApiBadRequestResponse({
    description:
      'Payload/diskon tidak valid (VALIDATION_ERROR) atau header Idempotency-Key tidak valid (IDEMPOTENCY_KEY_REQUIRED)',
    schema: {
      example: {
        message: 'Diskon tidak boleh melebihi subtotal',
        code: 'VALIDATION_ERROR',
      },
    },
  })
  @ApiUnauthorizedResponse({
    description: 'Token tidak ada atau tidak valid',
    schema: {
      example: {
        message: 'Token tidak ada atau tidak valid',
        code: 'UNAUTHORIZED',
      },
    },
  })
  @ApiForbiddenResponse({
    description: 'Akun pengguna tidak aktif',
    schema: {
      example: {
        message: 'Akun pengguna tidak aktif',
        code: 'USER_INACTIVE',
      },
    },
  })
  @ApiNotFoundResponse({
    description: 'Salah satu barang dalam transaksi tidak ditemukan',
    schema: {
      example: {
        message:
          'Barang tidak ditemukan (99999999-9999-4999-8999-999999999999)',
        code: 'NOT_FOUND',
      },
    },
  })
  @ApiConflictResponse({
    description:
      'Stok tidak cukup (INSUFFICIENT_STOCK) atau Idempotency-Key dipakai pengguna lain (IDEMPOTENCY_KEY_CONFLICT)',
    schema: {
      example: {
        message:
          'Stok Oli Mesin 1L tidak cukup (productId: 55555555-5555-4555-8555-555555555555). Tersedia 1.',
        code: 'INSUFFICIENT_STOCK',
      },
    },
  })
  @ApiUnprocessableEntityResponse({
    description: 'Salah satu barang dalam transaksi sedang nonaktif',
    schema: {
      example: {
        message: 'Barang Oli Lama Nonaktif sedang nonaktif',
        code: 'PRODUCT_INACTIVE',
      },
    },
  })
  async create(
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() dto: CreateTransactionDto,
    @CurrentUser('id') userId: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.transactionsService.create(
      idempotencyKey,
      dto,
      userId,
    );
    if (result.replayed) {
      res.status(HttpStatus.OK);
      res.setHeader('Idempotent-Replayed', 'true');
    }
    return result.transaction;
  }

  @Roles(Role.OWNER, Role.KASIR)
  @Get()
  @ApiOperation({
    summary:
      'Riwayat transaksi dengan filter nomor transaksi, rentang tanggal WIB, status, metode bayar, dan paginasi',
  })
  @ApiOkResponse({
    description:
      'Daftar riwayat transaksi berpaginasi diurutkan terbaru beserta rincian barang dan pencatat',
    schema: {
      example: {
        data: [TRANSACTION_EXAMPLE],
        meta: {
          page: 1,
          limit: 20,
          total: 1,
          totalPages: 1,
        },
      },
    },
  })
  @ApiBadRequestResponse({
    description:
      'Query parameter tidak valid (mis. tanggal/enum/paginasi tidak valid atau endDate < startDate)',
    schema: {
      example: {
        message: 'endDate tidak boleh sebelum startDate',
        code: 'VALIDATION_ERROR',
      },
    },
  })
  @ApiUnauthorizedResponse({
    description: 'Token tidak ada atau tidak valid',
    schema: {
      example: {
        message: 'Token tidak ada atau tidak valid',
        code: 'UNAUTHORIZED',
      },
    },
  })
  @ApiForbiddenResponse({
    description: 'Akun pengguna tidak aktif',
    schema: {
      example: {
        message: 'Akun pengguna tidak aktif',
        code: 'USER_INACTIVE',
      },
    },
  })
  findAll(@Query() query: QueryTransactionDto) {
    return this.transactionsService.findAll(query);
  }

  @Roles(Role.OWNER, Role.KASIR)
  @Get(':id')
  @ApiOperation({
    summary: 'Detail transaksi beserta rincian barang, pencatat, dan info pembatalan',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID transaksi',
  })
  @ApiOkResponse({
    description: 'Detail transaksi lengkap beserta rincian barang dan pencatat',
    schema: {
      example: {
        data: TRANSACTION_EXAMPLE,
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'UUID transaksi tidak valid',
    schema: {
      example: {
        message: 'Validation failed (uuid is expected)',
        code: 'VALIDATION_ERROR',
      },
    },
  })
  @ApiUnauthorizedResponse({
    description: 'Token tidak ada atau tidak valid',
    schema: {
      example: {
        message: 'Token tidak ada atau tidak valid',
        code: 'UNAUTHORIZED',
      },
    },
  })
  @ApiForbiddenResponse({
    description: 'Akun pengguna tidak aktif',
    schema: {
      example: {
        message: 'Akun pengguna tidak aktif',
        code: 'USER_INACTIVE',
      },
    },
  })
  @ApiNotFoundResponse({
    description: 'Transaksi tidak ditemukan',
    schema: {
      example: {
        message: 'Transaksi tidak ditemukan',
        code: 'NOT_FOUND',
      },
    },
  })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.transactionsService.findOne(id);
  }

  @Roles(Role.OWNER)
  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Batalkan transaksi (Owner saja): wajib alasan, catat pengguna & waktu, ubah status menjadi DIBATALKAN, kembalikan stok secara atomik, hanya sekali',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID transaksi yang akan dibatalkan',
  })
  @ApiOkResponse({
    description:
      'Transaksi berhasil dibatalkan secara atomik (status DIBATALKAN, alasan/pengguna/waktu tercatat, stok dikembalikan, dan catatan stok BATAL tersimpan)',
    schema: {
      example: {
        data: CANCELLED_TRANSACTION_EXAMPLE,
      },
    },
  })
  @ApiBadRequestResponse({
    description:
      'UUID transaksi tidak valid atau alasan pembatalan kosong / kurang dari 5 karakter',
    schema: {
      example: {
        message: 'reason must be longer than or equal to 5 characters',
        code: 'VALIDATION_ERROR',
      },
    },
  })
  @ApiUnauthorizedResponse({
    description: 'Token tidak ada atau tidak valid',
    schema: {
      example: {
        message: 'Token tidak ada atau tidak valid',
        code: 'UNAUTHORIZED',
      },
    },
  })
  @ApiForbiddenResponse({
    description:
      'Akses ditolak karena peran bukan OWNER (FORBIDDEN) atau akun pengguna tidak aktif (USER_INACTIVE)',
    schema: {
      example: {
        message: 'Anda tidak memiliki akses ke sumber daya ini',
        code: 'FORBIDDEN',
      },
    },
  })
  @ApiNotFoundResponse({
    description: 'Transaksi tidak ditemukan',
    schema: {
      example: {
        message: 'Transaksi tidak ditemukan',
        code: 'NOT_FOUND',
      },
    },
  })
  @ApiConflictResponse({
    description: 'Transaksi sudah pernah dibatalkan sebelumnya (hanya sekali)',
    schema: {
      example: {
        message: 'Transaksi sudah dibatalkan sebelumnya',
        code: 'TRANSACTION_ALREADY_CANCELLED',
      },
    },
  })
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelTransactionDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.transactionsService.cancel(id, dto, userId);
  }
}
