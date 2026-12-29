import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { QueryStockMovementDto } from './dto/query-stock-movement.dto';
import { StockAdjustmentDto } from './dto/stock-adjustment.dto';
import { StockInDto } from './dto/stock-in.dto';
import { StockService } from './stock.service';

const STOCK_MOVEMENT_EXAMPLE = {
  id: 'aaaa1111-1111-4111-8111-111111111111',
  productId: '77777777-7777-4777-8777-777777777777',
  userId: '22222222-2222-4222-8222-222222222222',
  movementType: 'MASUK',
  quantityChange: 10,
  stockAfter: 25,
  unitCost: 35000,
  referenceId: null,
  notes: 'Restock dari distributor A',
  createdAt: '2026-11-21T03:30:00.000Z',
  product: {
    id: '77777777-7777-4777-8777-777777777777',
    code: 'OLI-001',
    name: 'Oli Mesin Yamalube 1L',
    unit: 'botol',
  },
  user: {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Budi Kasir',
  },
};

@ApiTags('Stock')
@ApiBearerAuth()
@Controller()
export class StockController {
  constructor(private readonly stockService: StockService) {}

  @Roles(Role.OWNER, Role.KASIR)
  @Post('stock-in')
  @ApiOperation({
    summary: 'Catat barang masuk (Owner & Kasir; stok bertambah & tercatat di riwayat)',
  })
  @ApiCreatedResponse({
    description:
      'Barang masuk berhasil dicatat; stok barang bertambah dan catatan pergerakan MASUK tersimpan',
    schema: {
      example: {
        data: STOCK_MOVEMENT_EXAMPLE,
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'Payload tidak valid (mis. quantity < 1, unitCost < 0, atau field terlarang)',
    schema: {
      example: {
        message: 'quantity must not be less than 1',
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
    description: 'Barang tidak ditemukan',
    schema: {
      example: {
        message: 'Barang tidak ditemukan',
        code: 'NOT_FOUND',
      },
    },
  })
  @ApiUnprocessableEntityResponse({
    description: 'Barang sedang nonaktif sehingga tidak dapat menerima barang masuk',
    schema: {
      example: {
        message: 'Barang Oli Mesin Yamalube 1L sedang nonaktif',
        code: 'PRODUCT_INACTIVE',
      },
    },
  })
  stockIn(@Body() dto: StockInDto, @CurrentUser('id') userId: string) {
    return this.stockService.stockIn(dto, userId);
  }

  @Roles(Role.OWNER, Role.KASIR)
  @Get('stock-movements')
  @ApiOperation({
    summary: 'Riwayat pergerakan stok dengan filter barang, jenis, rentang tanggal WIB, dan paginasi',
  })
  @ApiOkResponse({
    description: 'Daftar riwayat pergerakan stok berpaginasi diurutkan terbaru',
    schema: {
      example: {
        data: [STOCK_MOVEMENT_EXAMPLE],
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
    description: 'Query parameter tidak valid (mis. UUID/tanggal tidak valid atau endDate < startDate)',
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
  findMovements(@Query() query: QueryStockMovementDto) {
    return this.stockService.findMovements(query);
  }

  @Roles(Role.OWNER)
  @Post('stock-adjustments')
  @ApiOperation({ summary: 'Penyesuaian stok bercatatan (Owner)' })
  @ApiCreatedResponse({
    description: 'Penyesuaian stok berhasil dicatat sebagai movement PENYESUAIAN',
    schema: {
      example: {
        data: {
          ...STOCK_MOVEMENT_EXAMPLE,
          movementType: 'PENYESUAIAN',
          quantityChange: -2,
          stockAfter: 12,
          unitCost: null,
          notes: 'Hasil stock opname bulanan',
        },
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'Payload tidak valid (mis. newQuantity < 0 atau notes kosong)',
    schema: {
      example: {
        message: 'notes should not be empty',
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
    description: 'Hanya Owner yang dapat melakukan penyesuaian stok',
    schema: {
      example: {
        message: 'Anda tidak memiliki akses untuk aksi ini',
        code: 'FORBIDDEN',
      },
    },
  })
  @ApiNotFoundResponse({
    description: 'Barang tidak ditemukan',
    schema: {
      example: {
        message: 'Barang tidak ditemukan',
        code: 'NOT_FOUND',
      },
    },
  })
  adjust(
    @Body() dto: StockAdjustmentDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.stockService.adjust(dto, userId);
  }
}
