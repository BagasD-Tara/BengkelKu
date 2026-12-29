import { Controller, Get } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../../common/decorators/roles.decorator';
import { DashboardService } from './dashboard.service';

const DASHBOARD_SUMMARY_EXAMPLE = {
  todayRevenue: 245000,
  todayTransactionCount: 3,
  activeProductCount: 32,
  lowStockCount: 4,
  outOfStockCount: 2,
  lowStockItems: [
    {
      id: '77777777-7777-4777-8777-777777777700',
      code: 'BUS-001',
      name: 'Busi NGK Iridium',
      stockQuantity: 0,
      minimumStock: 5,
      stockStatus: 'HABIS',
    },
    {
      id: '55555555-5555-4555-8555-555555555555',
      code: 'OLI-001',
      name: 'Oli Mesin Yamalube 1L',
      stockQuantity: 3,
      minimumStock: 5,
      stockStatus: 'MENIPIS',
    },
  ],
  topProducts: [
    {
      productId: '55555555-5555-4555-8555-555555555555',
      name: 'Oli Mesin Yamalube 1L',
      totalQuantity: 18,
    },
  ],
  recentActivities: [
    {
      type: 'TRANSACTION',
      label: 'TRX-20261205-000012 - Rp80.000 (SELESAI)',
      at: '2026-12-05T03:15:00.000Z',
    },
    {
      type: 'STOCK_IN',
      label: 'Barang masuk Oli Mesin Yamalube 1L (+10)',
      at: '2026-12-05T02:30:00.000Z',
    },
  ],
};

@ApiTags('Dashboard')
@ApiBearerAuth()
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Roles(Role.OWNER, Role.KASIR)
  @Get()
  @ApiOperation({
    summary:
      'Ringkasan dashboard hari ini (WIB): pendapatan, jumlah transaksi, jumlah jenis barang aktif, stok menipis/habis, barang terlaris 7 hari terakhir, dan aktivitas terbaru',
  })
  @ApiOkResponse({
    description:
      'Ringkasan operasional bengkel hari ini (WIB). Pendapatan & barang terlaris hanya menghitung transaksi berstatus SELESAI.',
    schema: {
      example: {
        data: DASHBOARD_SUMMARY_EXAMPLE,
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
  getSummary() {
    return this.dashboardService.getSummary();
  }
}
