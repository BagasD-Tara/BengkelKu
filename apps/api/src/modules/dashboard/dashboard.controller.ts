import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../../common/decorators/roles.decorator';
import { DashboardService } from './dashboard.service';

@ApiTags('Dashboard')
@ApiBearerAuth()
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Roles(Role.OWNER, Role.KASIR)
  @Get()
  @ApiOperation({ summary: 'Ringkasan dashboard hari ini (WIB)' })
  getSummary() {
    return this.dashboardService.getSummary();
  }
}

